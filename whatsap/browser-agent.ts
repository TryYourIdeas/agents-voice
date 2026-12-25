// browser-agent.ts
//
// The agent as the Chrome side panel sees it: the default agent with the same model, skills, device memory and
// specialists, but only tools that read and search, because web page text reaches it. queue_message is the one that writes: it sends
// nothing, and the user confirms in the web UI. See
// docs/superpowers/specs/2026-12-14-extension-whatsapp-agent-design.md (repo root).

import { HumanMessage } from "@langchain/core/messages";
import { buildDefaultAgent } from "./agent.ts";
import { buildNamedAgent, listAgentHeaders } from "./named-agents.ts";
import { model, sharedTools } from "./shared.ts";
import { runTurn } from "./lib/compaction/runner.ts";
import { loggedTurn, reasoningModelName } from "./lib/agent-logs.ts";
import { extractReplyText, agentRecursionLimit, isRecursionLimitError, RECURSION_LIMIT_REPLY } from "./util.ts";
import type { AgentOverrides } from "./lib/agent-overrides.ts";
import { postProposeTool } from "./tools/post-propose.tool.ts";

const BROWSER_TOOL_NAMES = ["read_file", "list_directory", "check_directory_exists", "fetch_url", "web_search", "get_current_datetime", "queue_message"];
const browserTools = sharedTools.filter((t) => BROWSER_TOOL_NAMES.includes(t.name));

/**
 * Specialists that only talk, plus post-writer, which here can only *propose* a post (post_propose): the user starts
 * the run with Confirm in the panel (lib/pending-post.ts). Mail and task-scheduler act for the user, so not offered.
 */
export const BROWSER_AGENTS = ["critical-thinking-analyst", "enem-essay-coach", "math-coach", "pitch-coach", "post-writer", "story-coach", "system-design-coach"];

export const browserToolsOf = (agentName: string) => (agentName === "post-writer" ? [...browserTools, postProposeTool] : browserTools);

const agentHeaders = () => listAgentHeaders().filter((h) => BROWSER_AGENTS.includes(h.name));

type Agent = ReturnType<typeof buildDefaultAgent>;
const agents = new Map<string, Agent>();

function cached(key: string, build: () => Agent): Agent {
    let agent = agents.get(key);
    if (!agent) agents.set(key, (agent = build()));
    return agent;
}

async function invoke(agent: Agent, message: string, threadId: string): Promise<string> {
    try {
        const { messages } = await agent.invoke(
            { messages: [new HumanMessage(message)] },
            { recursionLimit: agentRecursionLimit(), configurable: { thread_id: threadId } }
        );
        return extractReplyText(messages);
    } catch (err) {
        if (!isRecursionLimitError(err)) throw err;
        return RECURSION_LIMIT_REPLY;
    }
}

const turn = (threadId: string, getAgent: () => Agent, message: string) =>
    runTurn(threadId, getAgent, model, () => invoke(getAgent(), message, threadId));

function callSpecialist(device: string, agentName: string, task: string, chatId: string): Promise<string> {
    if (!BROWSER_AGENTS.includes(agentName)) throw new Error(`Agent '${agentName}' is not available from the browser.`);
    const threadId = `device:${device}:agent:${agentName}:${chatId}`;
    const getAgent = () =>
        cached(`${device}:${agentName}`, () => buildNamedAgent(device, agentName, { browser: true, tools: browserToolsOf(agentName) }));
    return loggedTurn(
        { chatId: "side-panel", threadId, agent: agentName, model: process.env.ANTHROPIC_MODEL, reasoningModel: reasoningModelName(), userMessage: task },
        () => turn(threadId, getAgent, task),
        RECURSION_LIMIT_REPLY
    );
}

export function buildBrowserAgent(device: string, o: AgentOverrides = {}): Agent {
    return buildDefaultAgent(device, { tools: browserTools, delegate: callSpecialist, agentHeaders, ...o, browser: true });
}

// The log entry has no device: a replay would run it with the WhatsApp agent's tools.
function logged(threadId: string, userMessage: string, run: () => Promise<string>): Promise<string> {
    return loggedTurn(
        { chatId: "side-panel", threadId, agent: "ai-extension", model: process.env.ANTHROPIC_MODEL, reasoningModel: reasoningModelName(), userMessage },
        run,
        RECURSION_LIMIT_REPLY
    );
}

/** `loggedMessage` is what /logs shows: what the user typed first, then the page text. */
export function callBrowserAgent(device: string, sessionId: string, message: string, loggedMessage = message): Promise<string> {
    const threadId = `device:${device}:browser-${sessionId}`;
    return logged(threadId, loggedMessage, () => turn(threadId, () => cached(device, () => buildBrowserAgent(device)), message));
}

export async function logBrowserExchange(sessionId: string, userMessage: string, reply: string): Promise<void> {
    await logged(sessionId, userMessage, async () => reply);
}
