// Sends a pending message to the recipients the user chose, one at a time. Only the web UI starts this.

import whatsapp from "whatsapp-web.js";
import { OutboxRefusal, type Delivery, type OutboundMessage, type Outbox } from "./outbox.ts";
import { listRecipients, type Recipient } from "./chat-list.ts";
import { beginBotSend } from "./own-messages.ts";

const { MessageMedia } = whatsapp;
const DEFAULT_INTERVAL_MS = 3000;
const DEFAULT_SEND_TIMEOUT_MS = 120_000;

/** WhatsApp did not confirm a send. Never tried again by itself: the message can still arrive. */
class Unconfirmed extends Error {}

export function createDelivery({
    outbox,
    clientOf,
    recipientsOf = listRecipients,
    pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
    intervalMs = DEFAULT_INTERVAL_MS,
    sendTimeoutMs = DEFAULT_SEND_TIMEOUT_MS,
}: {
    outbox: Outbox;
    /** The client of a connected device. */
    clientOf: (device: string) => any | undefined;
    recipientsOf?: (client: any) => Promise<Recipient[]>;
    pause?: (ms: number) => Promise<void>;
    intervalMs?: number;
    sendTimeoutMs?: number;
}) {
    const sending = new Set<string>();

    async function sendTo(client: any, chatId: string, content: unknown, options?: object): Promise<void> {
        // Registered so that bot.ts does not read its own message as input.
        const done = beginBotSend(chatId);
        let sent: unknown;
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
            sent = await Promise.race([
                // Without waitUntilMsgSent it returns when the message is only in the local chat.
                client.sendMessage(chatId, content, { ...options, waitUntilMsgSent: true }),
                new Promise((_, reject) => {
                    timer = setTimeout(() => reject(new Unconfirmed("No answer from WhatsApp: the message can arrive or not.")), sendTimeoutMs);
                }),
            ]);
        } finally {
            clearTimeout(timer);
            done(sent);
        }
        // whatsapp-web.js returns nothing, with no error, when it does not find the chat.
        if (!sent) throw new Unconfirmed("WhatsApp did not take the message.");
    }

    async function deliver(client: any, message: OutboundMessage, data: Uint8Array | undefined, chatId: string) {
        const { file, text } = message;
        if (!file) return sendTo(client, chatId, text);
        const media = new MessageMedia(file.mimeType, Buffer.from(data!).toString("base64"), file.name);
        const options = text ? { caption: text } : {};
        const asDocument = { ...options, sendMediaAsDocument: true };
        if (!/^(image|video|audio)\//.test(file.mimeType)) return sendTo(client, chatId, media, asDocument);
        try {
            await sendTo(client, chatId, media, options);
        } catch (err) {
            // Chromium has no H.264 encoder: WhatsApp Web can refuse a video or a GIF as media.
            if (err instanceof Unconfirmed || !/^video\/|^image\/gif$/.test(file.mimeType)) throw err;
            await sendTo(client, chatId, media, asDocument);
        }
    }

    async function prepare(device: string, id: string, recipientIds: string[], seen: number) {
        const message = await outbox.get(device, id);
        if (!message) throw new OutboxRefusal("There is no such message.");
        if (message.deliveries.length !== seen) throw new OutboxRefusal("This message was sent from another page. Read it again before you send.");
        const client = clientOf(device);
        if (!client) throw new OutboxRefusal(`The device '${device}' is not connected.`);
        if (!recipientIds.length) throw new OutboxRefusal("Select at least one recipient.");
        const chats = new Map((await recipientsOf(client)).map((chat) => [chat.id, chat]));
        const deliveries: Delivery[] = [...new Set(recipientIds)].map((recipientId) => {
            const chat = chats.get(recipientId);
            if (!chat) throw new OutboxRefusal(`'${recipientId}' is not a chat of this device.`);
            return { recipientId, recipientName: chat.name, result: "not_sent" };
        });
        const data = message.file ? await outbox.loadFile(message) : undefined;
        message.deliveries.push(...deliveries);
        await outbox.save(message);
        return { client, message, deliveries, data };
    }

    async function run({ client, message, deliveries, data }: Awaited<ReturnType<typeof prepare>>) {
        for (const [index, delivery] of deliveries.entries()) {
            if (index) await pause(intervalMs);
            try {
                await deliver(client, message, data, delivery.recipientId);
                delivery.result = "sent";
            } catch (err) {
                delivery.result = "failed";
                delivery.error = (err as Error)?.message?.split("\n")[0];
                console.error(`[outbox] send to ${delivery.recipientId} failed: ${delivery.error}`);
            }
            delivery.at = new Date().toISOString();
            // Not fatal: the next save has this result too.
            await outbox.save(message).catch((err) => console.error("[outbox] could not record a delivery:", err));
        }
    }

    return {
        /**
         * `seen` is the number of deliveries the user saw: a second page cannot send again without knowing.
         * Rejects with OutboxRefusal before anything is sent; `done` ends when every recipient has a result.
         */
        async send(device: string, id: string, recipientIds: string[], seen: number): Promise<{ done: Promise<void> }> {
            const key = `${device}/${id}`;
            if (sending.has(key)) throw new OutboxRefusal("This message is being sent.");
            sending.add(key); // before the first await, so that two requests cannot both start
            try {
                const prepared = await prepare(device, id, recipientIds, seen);
                const done = run(prepared)
                    .catch((err) => console.error("[outbox] send stopped:", err))
                    .finally(() => sending.delete(key));
                return { done };
            } catch (err) {
                sending.delete(key);
                throw err;
            }
        },
        isSending: (device: string, id: string) => sending.has(`${device}/${id}`),
    };
}
export type OutboxDelivery = ReturnType<typeof createDelivery>;
