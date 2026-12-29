// A send that counts only when WhatsApp confirms it. Used by the outbox delivery and the job announcements.

import { beginBotSend } from "./own-messages.ts";

const DEFAULT_SEND_TIMEOUT_MS = 120_000;

/** WhatsApp did not confirm a send. Never tried again by itself: the message can still arrive. */
export class Unconfirmed extends Error {}

export async function sendConfirmed(client: any, chatId: string, content: unknown, options?: object, timeoutMs = DEFAULT_SEND_TIMEOUT_MS): Promise<void> {
    // Registered so that bot.ts does not read its own message as input.
    const done = beginBotSend(chatId);
    let sent: unknown;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        sent = await Promise.race([
            // Without waitUntilMsgSent it returns when the message is only in the local chat.
            client.sendMessage(chatId, content, { ...options, waitUntilMsgSent: true }),
            new Promise((_, reject) => {
                timer = setTimeout(() => reject(new Unconfirmed("No answer from WhatsApp: the message can arrive or not.")), timeoutMs);
            }),
        ]);
    } finally {
        clearTimeout(timer);
        done(sent);
    }
    // whatsapp-web.js returns nothing, with no error, when it does not find the chat.
    if (!sent) throw new Unconfirmed("WhatsApp did not take the message.");
}
