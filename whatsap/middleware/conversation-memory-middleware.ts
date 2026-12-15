import { createMiddleware, tool } from "langchain";
import { z } from "zod";
import { parseConversation, readMemory, saveExtraction } from "../lib/compaction/memory-store.ts";

// Puts what conversation compaction saved (see lib/compaction/) back into the system prompt, and has the
// agent save names right away, since a short chat is never compacted. Saved facts about the user are kept
// out of group chats (other people read the reply) and scheduled runs (no known chat).
export function createConversationMemoryMiddleware(root = "devices", opts: { readOnly?: boolean } = {}) {
    // Append-only, unlike the file tools, which overwrite; and part of the middleware, so agents without
    // file tools have it too.
    const rememberUserFact = tool(
        async ({ fact }: { fact: string }, config) => {
            const threadId = config?.configurable?.thread_id as string | undefined;
            const key = threadId ? parseConversation(threadId) : undefined;
            const text = fact.replace(/\s+/g, " ").trim();
            if (!key || key.chatId.endsWith("@g.us") || !text) return "Not saved: facts are only kept from a direct chat with the user.";
            saveExtraction(key, { userFacts: [text], notes: [] }, root);
            return "Saved.";
        },
        {
            name: "remember_user_fact",
            description: "Save one lasting fact about the user or a person they mention (name, role, preference). Call it as soon as the user says it.",
            schema: z.object({ fact: z.string().describe("One short sentence, saying who it is about") }),
        }
    );

    return createMiddleware({
        name: "conversationMemoryMiddleware",
        tools: opts.readOnly ? [] : [rememberUserFact],
        wrapModelCall: async (request, handler) => {
            const threadId = (request.runtime as any)?.configurable?.thread_id as string | undefined;
            const key = threadId ? parseConversation(threadId) : undefined;
            if (!key) return handler(request);

            const group = key.chatId.endsWith("@g.us");
            const { userFacts, notes } = readMemory(key, root);
            let addendum = "";
            if (!group) {
                if (!opts.readOnly) addendum +=
                    `\n\n## Names and people\n\nWhen the user says their name or who a person is, call ` +
                    `remember_user_fact at once, saying whether it is the user or someone they mention, with their ` +
                    `role. Do not edit user-facts.md with the file tools. A name that appears in a story is not the ` +
                    `user's name unless they say so. Never guess the user's name.`;
                if (userFacts) addendum += `\n\n## About the user\n\n${userFacts}`;
            }
            if (notes) addendum += `\n\n## Earlier in this conversation\n\nOlder messages were removed; these are the notes. Newer lines win.\n\n${notes}`;

            return addendum ? handler({ ...request, systemMessage: request.systemMessage.concat(addendum) }) : handler(request);
        },
    });
}
