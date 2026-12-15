import { createMessageTypeTraceMiddleware } from "./lib/message-trace.ts";
import { readFileSync, readdirSync, existsSync } from "fs";
import path from "node:path";
import { createAgent, tool } from "langchain";
import { z } from "zod";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";

import { model, visionModel, sharedTools, sharedCheckpointer } from "./shared.ts";
import { thinkingNoticeMiddleware } from "./middleware/thinking-notice-middleware.ts";
import { yahooListEmailsTool, yahooReadEmailTool, yahooDraftEmailTool } from "./tools/yahoo-mail.tool.ts";
import { postQueuePromptTool, postRunPipelineTool } from "./tools/generate-posts.tool.ts";
import { createVisionRoutingMiddleware } from "./lib/vision-routing.ts";
import { datetimeMiddleware } from "./middleware/datetime-middleware.ts";
import { createMemoryMiddleware } from "./middleware/memory-middleware.ts";
import { createConversationMemoryMiddleware } from "./middleware/conversation-memory-middleware.ts";
import { runTurn, whenIdle } from "./lib/compaction/runner.ts";
import { deleteConversationNotes } from "./lib/compaction/memory-store.ts";
import { browserChannelMiddleware } from "./middleware/browser-channel-middleware.ts";
import { agentLogsMiddleware } from "./middleware/agent-logs-middleware.ts";
import { fetchUrlGuardMiddleware } from "./middleware/fetch-url-guard-middleware.ts";
import { toolBudgetMiddleware } from "./middleware/tool-budget-middleware.ts";
import { toolErrorMiddleware } from "./middleware/tool-error-middleware.ts";
import type { AgentOverrides } from "./lib/agent-overrides.ts";
import { loggedTurn, reasoningModelName } from "./lib/agent-logs.ts";
import { extractReplyText, agentRecursionLimit, isRecursionLimitError, RECURSION_LIMIT_REPLY } from "./util.ts";
import {
    createSkillMiddleware,
    createLogModelCallMiddleware,
    parseFrontmatter,
    parseMetadataField,
    parseMetadataListField,
} from "langchain-agent-kit";

const logModelCallMiddleware = createLogModelCallMiddleware({ prefix: "[Middleware]" });
const messageTypeTraceMiddleware = createMessageTypeTraceMiddleware({ prefix: "[Middleware]" });
const visionRoutingMiddleware = createVisionRoutingMiddleware(visionModel);

// Named agents (whatsap/agents/<name>/agent.md) — each one is its own
// createAgent instance per device (see agent.ts's getDefaultAgent for the
// same reasoning), with its own system prompt, optionally its own skills
// (agents/<name>/skills/*/SKILL.md layered on top of the global ./skills),
// and optionally restricted to a subset of the shared tools.
//
// Split out of agent.ts specifically so agent.ts's delegation middleware
// (middleware/agent-delegation-middleware.ts, which needs callNamedAgent and
// listAgentHeaders) doesn't create a circular import with agent.ts.
//
// Directory names double as agent identifiers, so they're validated the same
// way voice IDs are in text-to-speech (_VOICE_ID_RE) to rule out path
// traversal (e.g. "../../etc/passwd") before ever touching the filesystem.
const AGENTS_DIR = "./agents";
const AGENT_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

interface AgentHeader {
    name: string;
    description: string;
    // undefined = no restriction (every shared tool / every discovered
    // skill); [] = explicitly none. See frontmatter.ts's
    // parseMetadataListField for why those two cases are distinguished.
    allowedTools?: string[];
    allowedSkills?: string[];
    content: string;
}

function parseAgentFile(fileText: string, fallbackName: string): AgentHeader {
    const { metadata, content } = parseFrontmatter(fileText);
    const name = parseMetadataField(metadata, "name") || fallbackName;
    const description = parseMetadataField(metadata, "description") || "";
    const allowedTools = parseMetadataListField(metadata, "allowed-tools");
    const allowedSkills = parseMetadataListField(metadata, "allowed-skills");
    return { name, description, allowedTools, allowedSkills, content };
}

export function readAgentHeader(agentName: string): AgentHeader | undefined {
    const agentMdPath = path.join(AGENTS_DIR, agentName, "agent.md");
    if (!existsSync(agentMdPath)) return undefined;
    return parseAgentFile(readFileSync(agentMdPath, "utf-8"), agentName);
}

export function listAvailableAgents(): string[] {
    if (!existsSync(AGENTS_DIR)) return [];
    return readdirSync(AGENTS_DIR, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && existsSync(path.join(AGENTS_DIR, entry.name, "agent.md")))
        .map((entry) => entry.name);
}

// name + description for every available agent — what the delegation
// middleware shows the default agent, mirroring how skillMiddleware shows
// name + description for every available skill. Agent *definitions* are
// global (not per-device) — only their runtime instances (below) are.
export function listAgentHeaders(): { name: string; description: string }[] {
    return listAvailableAgents()
        .map((name) => readAgentHeader(name))
        .filter((h): h is AgentHeader => Boolean(h))
        .map(({ name, description }) => ({ name, description }));
}

// A named-agent-only tool (not part of sharedTools/shared.ts, which would
// create a circular import — this file already imports shared.ts for
// model/sharedTools/sharedCheckpointer) for discovering other named agents.
// Needed because list_directory became device-scoped (see
// lib/device-scoped-path.ts) and can no longer point at the global ./agents
// directory the way task-scheduler's agent.md previously relied on.
export const listAvailableAgentsTool = tool(
    async () => {
        const headers = listAgentHeaders();
        if (headers.length === 0) {
            return "No named agents are currently configured.";
        }
        return headers.map((h) => `- ${h.name}: ${h.description}`).join("\n");
    },
    {
        name: "list_available_agents",
        description: "List every named agent currently configured (name + description) — use this to confirm a named agent exists before referencing it.",
        schema: z.object({}),
    }
);

// Tools only named agents may use (never the default agent): the Yahoo mail
// tools are reachable only through the `mail` agent, which the default agent
// can still delegate to.
const namedOnlyTools = [yahooListEmailsTool, yahooReadEmailTool, yahooDraftEmailTool, postQueuePromptTool, postRunPipelineTool];

// Keyed by `${deviceName}:${agentName}` — one instance per device per agent.
const namedAgents = new Map<string, ReturnType<typeof createAgent>>();

export function buildNamedAgent(deviceName: string, agentName: string, o: AgentOverrides = {}): ReturnType<typeof createAgent> {
    if (!AGENT_NAME_RE.test(agentName)) {
        throw new Error(`Invalid agent name '${agentName}'.`);
    }

    const header = readAgentHeader(agentName);
    if (!header) {
        throw new Error(`Agent '${agentName}' not found.`);
    }

    // allowed-tools restricts this agent to a named subset of sharedTools
    // (see agent.md's frontmatter); omitted means no restriction, matching
    // every named agent's behavior before this field existed.
    // A replay passes its own (mock) tool list instead: only those can be used, filtered by allowed-tools.
    const tools = o.tools
        ? header.allowedTools ? o.tools.filter((t) => header.allowedTools!.includes(t.name)) : o.tools
        : header.allowedTools
          ? [...sharedTools, listAvailableAgentsTool, ...namedOnlyTools].filter((t) => header.allowedTools!.includes(t.name))
          : sharedTools;

    // Layers this agent's own skills (agents/<name>/skills/*/SKILL.md, if
    // any) on top of the global ones in ./skills — further restricted to
    // allowed-skills if the agent declares it.
    const agentSkillsDir = path.join(AGENTS_DIR, agentName, "skills");
    return createAgent({
        model: o.model ?? model,
        tools,
        checkpointer: o.checkpointer ?? sharedCheckpointer,
        systemPrompt: new SystemMessage(header.content),
        middleware: [
            createSkillMiddleware("./skills", { extraDirs: [agentSkillsDir], allowedSkills: header.allowedSkills }),
            createMemoryMiddleware(`devices/${deviceName}/memory`, { readOnly: o.browser }),
            ...(o.replay ? [] : [createConversationMemoryMiddleware("devices", { readOnly: o.browser })]),
            datetimeMiddleware,
            ...(o.browser ? [browserChannelMiddleware] : o.replay ? [] : [visionRoutingMiddleware, thinkingNoticeMiddleware]),
            logModelCallMiddleware,
            messageTypeTraceMiddleware,
            agentLogsMiddleware,
            // after the logger so blocked fetches are logged too
            fetchUrlGuardMiddleware,
            toolBudgetMiddleware,
            // innermost: any tool error becomes a readable error result instead of aborting the turn
            toolErrorMiddleware,
        ],
    });
}

function getNamedAgent(deviceName: string, agentName: string): ReturnType<typeof createAgent> {
    const cacheKey = `${deviceName}:${agentName}`;
    const cached = namedAgents.get(cacheKey);
    if (cached) return cached;
    const namedAgent = buildNamedAgent(deviceName, agentName);
    namedAgents.set(cacheKey, namedAgent);
    return namedAgent;
}

export function callNamedAgent(
    deviceName: string,
    agentName: string,
    message: string,
    localThreadId: string,
    opts?: { recursionLimit?: number }
): Promise<string> {
    const threadId = `device:${deviceName}:agent:${agentName}:${localThreadId}`;
    return loggedTurn(
        { device: deviceName, chatId: localThreadId, threadId, agent: agentName, model: process.env.ANTHROPIC_MODEL, reasoningModel: reasoningModelName(), userMessage: message },
        () => runTurn(threadId, () => getNamedAgent(deviceName, agentName), model, () => runNamedAgent(deviceName, agentName, message, localThreadId, opts)),
        RECURSION_LIMIT_REPLY
    );
}

async function runNamedAgent(
    deviceName: string,
    agentName: string,
    message: string,
    localThreadId: string,
    opts?: { recursionLimit?: number }
): Promise<string> {
    const namedAgent = getNamedAgent(deviceName, agentName);
    let result;
    try {
        result = await namedAgent.invoke(
        { messages: [new HumanMessage(message)] },
        {
            recursionLimit: opts?.recursionLimit ?? agentRecursionLimit(),
            configurable: {
                // Namespaced by device and agent name so switching agents (or
                // talking to the default agent), or switching devices, never
                // cross-contaminates conversation memory.
                thread_id: `device:${deviceName}:agent:${agentName}:${localThreadId}`,
            },
        }
        );
    } catch (err) {
        if (!isRecursionLimitError(err)) throw err;
        console.error(`[${deviceName}] [debug] callNamedAgent('${agentName}') hit the recursion limit; replying with a fallback`);
        return RECURSION_LIMIT_REPLY;
    }
    const { messages: updatedMessages } = result;
    return extractReplyText(updatedMessages);
}

// Wipes every conversation thread this chat has, across the default agent
// and every named agent, for this device only — so the next message starts
// from a clean slate. localChatId must be the same value used to key
// threads elsewhere (chatId in bot.ts) — see callNamedAgent's thread_id
// above and agent.ts's callAgent for the corresponding default-agent thread.
export async function clearSession(deviceName: string, localChatId: string): Promise<void> {
    const agents = listAvailableAgents();
    const threads = [`device:${deviceName}:${localChatId}`, ...agents.map((a) => `device:${deviceName}:agent:${a}:${localChatId}`)];
    // Default thread first: a specialist it called is compacted only once its turn is done. A compaction
    // still running would otherwise write the notes back after they are deleted.
    for (const thread of threads) {
        await whenIdle(thread);
        await sharedCheckpointer.deleteThread(thread);
    }
    deleteConversationNotes(deviceName, localChatId, ["default", ...agents]);
}
