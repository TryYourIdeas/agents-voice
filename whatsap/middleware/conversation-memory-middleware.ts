import { createMiddleware } from "langchain";
import path from "node:path";
import { parseConversation, readMemory } from "../lib/compaction/memory-store.ts";

// Puts what conversation compaction saved (see lib/compaction/) back into the system prompt, and has the
// agent save names right away, since a short chat is never compacted. Saved facts about the user are kept
// out of group chats (other people read the reply) and scheduled runs (no known chat).
export function createConversationMemoryMiddleware(root = "devices") {
    return createMiddleware({
        name: "conversationMemoryMiddleware",
        wrapModelCall: async (request, handler) => {
            const threadId = (request.runtime as any)?.configurable?.thread_id as string | undefined;
            const key = threadId ? parseConversation(threadId) : undefined;
            if (!key) return handler(request);

            const group = key.chatId.endsWith("@g.us");
            const { userFacts, notes } = readMemory(key, root);
            let addendum = "";
            if (!group) {
                const factsFile = path.join(root, key.device, "memory", "user-facts.md");
                addendum +=
                    `\n\n## Names and people\n\nWhen the user says their name or who a person is, add it to ` +
                    `\`${factsFile}\` at once (keep what is there), saying whether it is the user or someone they ` +
                    `mention, with their role. A name that appears in a story is not the user's name unless they ` +
                    `say so. Never guess the user's name.`;
                if (userFacts) addendum += `\n\n## About the user\n\n${userFacts}`;
            }
            if (notes) addendum += `\n\n## Earlier in this conversation\n\nOlder messages were removed; these are the notes. Newer lines win.\n\n${notes}`;

            return addendum ? handler({ ...request, systemMessage: request.systemMessage.concat(addendum) }) : handler(request);
        },
    });
}
