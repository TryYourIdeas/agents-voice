import { ChatAnthropic } from "@langchain/anthropic";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";

export function createChatModel(settings: ReturnType<typeof recipeModelSettings> | object = {}): ChatAnthropic {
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
        ...settings,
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

const RECIPE_MAX_TOKENS = 4000;

/**
 * For the parsing recipe of a job watch. The reply is small, and a local reasoning model can reason about a page
 * until its context is full, so the reply is capped and the reasoning is off (`JOBS_MODEL_REASONING=true` keeps it).
 */
export function recipeModelSettings(env: Record<string, string | undefined>) {
    // Only a llama.cpp-like server knows this parameter; the Anthropic API refuses unknown ones.
    const localReasoningOff = env.ANTHROPIC_BASE_URL && env.JOBS_MODEL_REASONING !== "true";
    return {
        maxTokens: RECIPE_MAX_TOKENS,
        ...(localReasoningOff && { invocationKwargs: { chat_template_kwargs: { enable_thinking: false } } }),
    };
}

let recipeModel: ChatAnthropic | undefined;

export async function askRecipeModel(system: string, user: string): Promise<string> {
    recipeModel ??= createChatModel(recipeModelSettings(process.env));
    const reply = await recipeModel.invoke([new SystemMessage(system), new HumanMessage(user)]);
    return extractText(reply.content);
}
