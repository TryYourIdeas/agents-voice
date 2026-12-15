import { ChatAnthropic } from "@langchain/anthropic";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";

export function createChatModel(): ChatAnthropic {
    if (!process.env.ANTHROPIC_MODEL) {
        throw new Error("ANTHROPIC_MODEL environment variable is required (e.g. claude-sonnet-5)");
    }
    return new ChatAnthropic({
        model: process.env.ANTHROPIC_MODEL,
        temperature: 0,
        maxRetries: 2,
        // Same pattern as whatsap/shared.ts: the underlying Anthropic SDK reads
        // ANTHROPIC_BASE_URL / ANTHROPIC_API_KEY from the environment on its own,
        // so pointing this at a local model server needs no code change.
        maxTokens: process.env.MAX_TOKENS ? Number(process.env.MAX_TOKENS) : undefined,
        // A high maxTokens makes the Anthropic SDK require streaming (see
        // whatsap/shared.ts); invoke() collects the stream into the same result.
        streaming: true,
    });
}

export function extractText(content: string | Array<{ type: string; text?: string }>): string {
    if (typeof content === "string") return content;
    return content
        .filter((block): block is { type: "text"; text: string } => block.type === "text")
        .map((block) => block.text)
        .join("");
}

let model: ChatAnthropic | undefined;

/** A single model call without tools or memory. */
export async function askModel(system: string, user: string): Promise<string> {
    model ??= createChatModel();
    const reply = await model.invoke([new SystemMessage(system), new HumanMessage(user)]);
    return extractText(reply.content);
}
