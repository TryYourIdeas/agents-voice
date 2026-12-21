// Sends a short text notice to the chat a conversation belongs to (progress updates from long-running tools).
// Best effort: never throws, never waits, and does nothing in scheduled runs where nobody is waiting.
// Like thinking-notice-middleware, deliberately not registered with lib/own-messages.ts's beginBotSend.
import { resolveThreadChat } from "./thread-chat.ts";
import { tryGetWhatsAppClient } from "./whatsapp-client.ts";

export function sendChatNotice(threadId: string | undefined, text: string): boolean {
    const chat = resolveThreadChat(threadId);
    if ("error" in chat || chat.chatId.startsWith("scheduled:")) return false;
    const client = tryGetWhatsAppClient(chat.device);
    if (!client) return false;
    const failed = (err: unknown) => console.error(`[${chat.device}] [chat-notice] could not send:`, (err as Error)?.message ?? err);
    try {
        void Promise.resolve(client.sendMessage(chat.chatId, text)).catch(failed);
        return true;
    } catch (err) {
        failed(err);
        return false;
    }
}
