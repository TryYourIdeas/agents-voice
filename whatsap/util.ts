export function extractText(content: string | Array<{ type: string; text?: string }>): string {
    if (typeof content === "string") {
        return content;
    }

    // ChatAnthropic can return an array of content blocks (e.g. thinking + text)
    // instead of a plain string; only the text blocks are meant for the user.
    return content
        .filter((block): block is { type: "text"; text: string } => block.type === "text")
        .map((block) => block.text)
        .join("\n");
}

type AgentMessage = { type?: string; _getType?: () => string; content: string | Array<{ type: string; text?: string }> };

const messageKind = (m: AgentMessage): string | undefined => (typeof m._getType === "function" ? m._getType() : m.type);

/**
 * The text to send to the user for one agent run: everything the agent said since the user's last message,
 * in order. The final message alone is not enough: a model often writes its answer in the same step as a tool
 * call (e.g. the evaluation together with the call that saves a progress file) and then only adds a short
 * closing line, so the answer would never reach the chat. Steps with no text (tool calls only, thinking) and
 * tool output are left out.
 */
// A small model sometimes writes a tool call into its reply instead of making it (seen with a tool name the
// request did not declare), and the model server passes it on as text.
const LEAKED_TOOL_CALL = /<tool_call>\s*<function=([\w.-]+)>[\s\S]*?<\/tool_call>/g;

// The name of the first tool called as text. Code is only quoting it.
export function leakedToolCallName(text: string): string | undefined {
    const [match] = text.replace(/```[\s\S]*?```|`[^`\n]*`/g, "").matchAll(LEAKED_TOOL_CALL);
    return match?.[1];
}

// Outside code blocks only.
function stripLeakedToolCalls(text: string): string {
    return text
        .split(/(```[\s\S]*?```)/)
        .map((part) => (part.startsWith("```") ? part : part.replace(LEAKED_TOOL_CALL, "")))
        .join("");
}

export function extractReplyText(messages: AgentMessage[]): string {
    if (messages.length === 0) return "";
    const lastHuman = messages.map(messageKind).lastIndexOf("human");
    if (lastHuman === -1) return extractText(messages[messages.length - 1].content);
    return messages
        .slice(lastHuman + 1)
        .filter((m) => messageKind(m) === "ai")
        .map((m) => stripLeakedToolCalls(extractText(m.content)).trim())
        .filter(Boolean)
        .join("\n\n");
}

// Caps the agent's tool-call loop. Small local models (LFM3) can keep
// re-running the same web_search without ever answering; the default of 100
// then takes minutes to hit. Override with AGENT_RECURSION_LIMIT.
export function agentRecursionLimit(): number {
    const n = Number.parseInt(process.env.AGENT_RECURSION_LIMIT || '', 10);
    return Number.isFinite(n) && n > 0 ? n : 100;
}

// Scheduled tasks are batch jobs (research, write several files, report) with
// no user waiting, so they get more headroom than a chat reply: twice the chat
// limit unless SCHEDULED_RECURSION_LIMIT says otherwise.
export function scheduledRecursionLimit(): number {
    const n = Number.parseInt(process.env.SCHEDULED_RECURSION_LIMIT || '', 10);
    return Number.isFinite(n) && n > 0 ? n : agentRecursionLimit() * 2;
}

// Tool calls one request may make before the agent is forced to answer with what it has. Each tool call costs
// two graph steps (model + tool), so by default this is 40% of the recursion limit: the agent is cut off while
// it can still write an answer, instead of hitting the limit and replying "stuck looping". Override with
// TOOL_CALL_BUDGET (chat) / SCHEDULED_TOOL_CALL_BUDGET (scheduled tasks).
export function toolCallBudget(scheduled: boolean): number {
    const n = Number.parseInt((scheduled ? process.env.SCHEDULED_TOOL_CALL_BUDGET : process.env.TOOL_CALL_BUDGET) || '', 10);
    if (Number.isFinite(n) && n > 0) return n;
    return Math.max(5, Math.floor((scheduled ? scheduledRecursionLimit() : agentRecursionLimit()) * 0.4));
}

export const RECURSION_LIMIT_REPLY =
    "Sorry, I got stuck looping on tool calls without reaching an answer. Please try rephrasing or asking something narrower.";

export function isRecursionLimitError(err: unknown): boolean {
    return (err as any)?.lc_error_code === 'GRAPH_RECURSION_LIMIT' || (err as Error)?.name === 'GraphRecursionError';
}
