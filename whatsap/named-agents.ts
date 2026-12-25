import { createMessageTypeTraceMiddleware } from "./lib/message-trace.ts";
import { readFileSync, readdirSync, existsSync } from "fs";
import path from "node:path";
import { createAgent, tool } from "langchain";
import { z } from "zod";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";

import { model, visionModel, sharedTools, sharedCheckpointer } from "./shared.ts";
import { thinkingNoticeMiddleware } from "./middleware/thinking-notice-middleware.ts";
import { yahooListEmailsTool, yahooReadEmailTool, yahooDraftEmailTool } from "./tools/yahoo-mail.tool.ts";
import { postQueuePromptTool, postRunPipelineTool, postGenerateTool } from "./tools/generate-posts.tool.ts";
import { loadGenerationTools } from "./lib/generation-mcp.ts";
import { createVisionRoutingMiddleware } from "./lib/vision-routing.ts";
import { datetimeMiddleware } from "./middleware/datetime-middleware.ts";
import { createMemoryMiddleware } from "./middleware/memory-middleware.ts";
import { createConversationMemoryMiddleware } from "./middleware/conversation-memory-middleware.ts";
import { runTurn, whenIdle } from "./lib/compaction/runner.ts";
import { deleteConversationNotes } from "./lib/compaction/memory-store.ts";
import { browserChannelMiddleware } from "./middleware/browser-channel-middleware.ts";
import { agentLogsMiddleware } from "./middleware/agent-logs-middleware.ts";
import { leakedToolCallMiddleware } from "./middleware/leaked-tool-call-middleware.ts";
import { fetchUrlGuardMiddleware } from "./middleware/fetch-url-guard-middleware.ts";
import { toolBudgetMiddleware } from "./middleware/tool-budget-middleware.ts";
import { toolErrorMiddleware } from "./middleware/tool-error-middleware.ts";
import type { AgentOverrides } from "./lib/agent-overrides.ts";
import { loggedTurn, reasoningModelName } from "./lib/agent-logs.ts";
import { resolveThreadChat } from "./lib/thread-chat.ts";
import { saveBuiltStoryTool, saveBuiltPitchTool } from "./tools/save-built-piece.tool.ts";
import { recordCoachReply } from "./lib/practice-capture.ts";
import { practiceKindOfCoach } from "./lib/practice-rules.ts";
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

// The story-builder's way to have its draft reviewed. Named agents cannot delegate (no delegation middleware, so
// agents never chain into loops), so this tool is the one controlled exception: it can only reach story-coach,
// and story-coach has no such tool itself. The coach is told it is in review mode so it gives its feedback at
// once instead of starting a practice session or asking the user for a story.
export const STORY_REVIEW_INSTRUCTIONS =
    "REVIEW MODE: another agent (the story-builder) wrote the story below, not the user. Do not start a practice session, " +
    "do not ask anyone to tell or retell a story, and do not read or write your progress file. Evaluate the story with your " +
    "Story Evaluation Framework and answer with the score table, What Worked, Biggest Opportunity and How To Improve It " +
    "(concrete rewrites the author can apply). Skip 'Try This'.\n\n";

export type RunAgent = (device: string, agentName: string, message: string, chatId: string) => Promise<string>;

// The pitch-builder's counterpart: same idea and same safeguards, aimed at pitch-coach.
export const PITCH_REVIEW_INSTRUCTIONS =
    "REVIEW MODE: another agent (the pitch-builder) wrote the pitch below, not the user. Do not start a practice session, " +
    "do not ask anyone to say or redo a pitch, and do not read or write your progress file. Evaluate the pitch with your " +
    "Pitch Evaluation Framework, for the audience and situation stated below, and answer with the score table, What Worked, " +
    "Biggest Opportunity and How To Improve It (concrete rewrites the author can apply). Do not invent facts about the " +
    "business in your rewrites; use placeholders. Skip 'Try This'.\n\n";

// The agent runner is injected: a real run uses callNamedAgent, a replay uses its own runner (lib/replay/delegate.ts)
// so the coach runs with the replay model and the sandbox's tools, like the rest of the replayed process.
function createConsultCoachTool(runAgent: RunAgent, o: { toolName: string; coach: string; noun: string; instructions: string }) {
    return tool(
        async ({ text, focus }, config) => {
            const chat = resolveThreadChat(config?.configurable?.thread_id as string | undefined);
            if ("error" in chat) return `Could not consult the ${o.coach}: no chat context (${chat.error}).`;
            const message = o.instructions + (focus ? `Focus / context of this review: ${focus}\n\n` : "") + `--- ${o.noun.toUpperCase()} ---\n${text}`;
            try {
                // one review thread per chat, so the coach remembers its earlier feedback when it sees a revision
                return await runAgent(chat.device, o.coach, message, `${chat.chatId}:${o.noun}-review`);
            } catch (err: any) {
                return `Could not consult the ${o.coach}: ${err?.message || err}`;
            }
        },
        {
            name: o.toolName,
            description: `Send a ${o.noun} draft to the ${o.coach} agent for review and get back its score, strengths and concrete improvements. Send the complete ${o.noun} text each time, including after a revision.`,
            schema: z.object({
                text: z.string().describe(`The complete ${o.noun} text to review`),
                focus: z.string().optional().describe("Optional: audience/situation, or what changed since the last review"),
            }),
        }
    );
}

export function createConsultStoryCoachTool(runAgent: RunAgent) {
    return createConsultCoachTool(runAgent, { toolName: "consult_story_coach", coach: "story-coach", noun: "story", instructions: STORY_REVIEW_INSTRUCTIONS });
}
export function createConsultPitchCoachTool(runAgent: RunAgent) {
    return createConsultCoachTool(runAgent, { toolName: "consult_pitch_coach", coach: "pitch-coach", noun: "pitch", instructions: PITCH_REVIEW_INSTRUCTIONS });
}

const callAgentByName: RunAgent = (device, agentName, message, chatId) => callNamedAgent(device, agentName, message, chatId);
export const consultStoryCoachTool = createConsultStoryCoachTool(callAgentByName);
export const consultPitchCoachTool = createConsultPitchCoachTool(callAgentByName);

// Tools only named agents may use (never the default agent): the Yahoo mail
// tools are reachable only through the `mail` agent, which the default agent
// can still delegate to.
const namedOnlyTools = [yahooListEmailsTool, yahooReadEmailTool, yahooDraftEmailTool, postQueuePromptTool, postRunPipelineTool, postGenerateTool, consultStoryCoachTool, consultPitchCoachTool, saveBuiltStoryTool, saveBuiltPitchTool, ...(await loadGenerationTools())];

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
            leakedToolCallMiddleware,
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

export async function callNamedAgent(
    deviceName: string,
    agentName: string,
    message: string,
    localThreadId: string,
    opts?: { recursionLimit?: number; quotedByCoach?: boolean; userMessage?: string; destinationChat?: string }
): Promise<string> {
    const threadId = `device:${deviceName}:agent:${agentName}:${localThreadId}`;
    const reply = await loggedTurn(
        { device: deviceName, chatId: localThreadId, threadId, agent: agentName, model: process.env.ANTHROPIC_MODEL, reasoningModel: reasoningModelName(), userMessage: message },
        () => runTurn(threadId, () => getNamedAgent(deviceName, agentName), model, () => runNamedAgent(deviceName, agentName, message, localThreadId, opts)),
        RECURSION_LIMIT_REPLY
    );
    const practiceKind = practiceKindOfCoach(agentName);
    if (practiceKind) recordCoachReply(practiceKind, deviceName, localThreadId, message, reply, { quotedByCoach: opts?.quotedByCoach, userMessage: opts?.userMessage });
    return reply;
}

async function runNamedAgent(
    deviceName: string,
    agentName: string,
    message: string,
    localThreadId: string,
    opts?: { recursionLimit?: number; destinationChat?: string }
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
                destination_chat: opts?.destinationChat,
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
