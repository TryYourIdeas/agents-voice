// middleware/thinking-notice-middleware.ts
//
// Tells the user the agent is still working: sends a short message to the chat
// right before every LLM call, by the default agent and by named (sub)agents.
// Only live conversations get it; scheduled runs have nobody waiting.
// THINKING_MESSAGE changes the text; set it empty to turn the notice off.
//
// Deliberately not registered with lib/own-messages.ts's beginBotSend: that
// makes bot.ts ignore the user's own voice notes in the chat for 15s after each
// send, and the echo of this text triggers nothing anyway.

import { createMiddleware } from "langchain";
import { getConfig } from "@langchain/langgraph";
import { resolveThreadChat } from "../lib/thread-chat.ts";
import { tryGetWhatsAppClient } from "../lib/whatsapp-client.ts";

export const DEFAULT_THINKING_MESSAGE = "thinking...";

function sendNotice(threadId: string | undefined): void {
    const text = (process.env.THINKING_MESSAGE ?? DEFAULT_THINKING_MESSAGE).trim();
    if (!text) return;
    const chat = resolveThreadChat(threadId);
    // a sub-agent of a scheduled run resolves to the run's "scheduled:..." id, not a chat
    if ("error" in chat || chat.chatId.startsWith("scheduled:")) return;
    const client = tryGetWhatsAppClient(chat.device);
    if (!client) return;
    const failed = (err: unknown) => console.error(`[${chat.device}] [thinking-notice] could not send:`, (err as Error)?.message ?? err);
    // Not awaited: a slow send must not delay the model call.
    try {
        void Promise.resolve(client.sendMessage(chat.chatId, text)).catch(failed);
    } catch (err) {
        failed(err);
    }
}

export const thinkingNoticeMiddleware = createMiddleware({
    name: "thinkingNoticeMiddleware",
    wrapModelCall: (request, handler) => {
        sendNotice(getConfig()?.configurable?.thread_id as string | undefined);
        return handler(request);
    },
});
