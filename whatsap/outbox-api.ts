// The outbox on the internal API, for the web UI (/share). Every call needs the header x-outbox-token: other
// containers, and the agent's own tools, can reach the internal API, but only the web UI may send.
//
//   GET  /api/outbox                       -> messages with their status
//   GET  /api/outbox/:device/:id/file      -> the file
//   GET  /api/outbox/recipients/:device    -> the chats of a connected device
//   POST /api/outbox/:device/:id/send      {recipientIds, seen} -> 202
//   POST /api/outbox/:device/:id/discard   -> 204

import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { NotConfigured } from "@jlabrada/storage";
import { OutboxRefusal, statusOf, type Outbox } from "./lib/outbox.ts";
import { createDelivery, type OutboxDelivery } from "./lib/outbox-delivery.ts";
import { outboxFromEnv } from "./lib/outbox-source.ts";
import { listRecipients } from "./lib/chat-list.ts";
import { getDeviceStatus } from "./lib/device-status.ts";
import { tryGetWhatsAppClient } from "./lib/whatsapp-client.ts";

export interface ApiResponse {
    status: number;
    headers?: Record<string, string>;
    /** Bytes are sent as they are; anything else as JSON. */
    body?: unknown;
}

const sendSchema = z.object({ recipientIds: z.array(z.string()), seen: z.number().int().nonnegative() });
const error = (status: number, message: string): ApiResponse => ({ status, body: { error: message } });
const notFound = () => error(404, "Not found.");

function sameToken(given: string | undefined, expected: string): boolean {
    const a = Buffer.from(given ?? "");
    const b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b);
}

export function createOutboxApi({ outbox, delivery, clientOf, recipientsOf = listRecipients, token }: {
    outbox: Outbox;
    delivery: OutboxDelivery;
    clientOf: (device: string) => any | undefined;
    recipientsOf?: typeof listRecipients;
    token: string | undefined;
}) {
    async function route(method: string, pathname: string, rawBody: string): Promise<ApiResponse> {
        if (method === "GET" && pathname === "/api/outbox") {
            const messages = await outbox.list();
            return {
                status: 200,
                body: messages.map((m) => ({ ...m, status: delivery.isSending(m.device, m.id) ? "sending" : statusOf(m) })),
            };
        }

        const recipients = pathname.match(/^\/api\/outbox\/recipients\/([^/]+)$/);
        if (method === "GET" && recipients) {
            const client = clientOf(recipients[1]);
            if (!client) return error(409, `The device '${recipients[1]}' is not connected.`);
            return { status: 200, body: await recipientsOf(client) };
        }

        const match = pathname.match(/^\/api\/outbox\/([^/]+)\/([^/]+)\/(file|send|discard)$/);
        if (!match || method !== (match[3] === "file" ? "GET" : "POST")) return notFound();
        const [, device, id, action] = match;
        const message = await outbox.get(device, id);
        if (!message) return notFound();

        if (action === "file") {
            if (!message.file) return notFound();
            return {
                status: 200,
                headers: {
                    "Content-Type": message.file.mimeType,
                    "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(message.file.name)}`,
                    "X-Content-Type-Options": "nosniff",
                },
                body: await outbox.loadFile(message),
            };
        }
        if (action === "discard") {
            if (delivery.isSending(device, id)) return error(409, "This message is being sent.");
            await outbox.discard(device, id);
            return { status: 204 };
        }
        let parsed;
        try {
            parsed = sendSchema.parse(JSON.parse(rawBody));
        } catch {
            return error(400, "Give recipientIds, a list of chat ids, and seen, a number.");
        }
        await delivery.send(device, id, parsed.recipientIds, parsed.seen);
        return { status: 202, body: {} };
    }

    return async (method: string, pathname: string, givenToken: string | undefined, rawBody: string): Promise<ApiResponse> => {
        if (!token) return error(503, "OUTBOX_UI_TOKEN is not set.");
        if (!sameToken(givenToken, token)) return error(401, "Wrong token.");
        try {
            return await route(method, pathname, rawBody);
        } catch (err) {
            if (err instanceof OutboxRefusal) return error(409, err.message);
            if (err instanceof NotConfigured) return error(503, err.message);
            console.error("[outbox] request failed:", err);
            return error(500, "The request failed.");
        }
    };
}

let handler: ReturnType<typeof createOutboxApi> | undefined;

/** The handler of the running bot. Made at the first request: the settings come from the environment. */
export function handleOutboxRequest(method: string, pathname: string, token: string | undefined, body: string): Promise<ApiResponse> {
    if (!handler) {
        const outbox = outboxFromEnv();
        const clientOf = (device: string) =>
            getDeviceStatus(device)?.state === "connected" ? tryGetWhatsAppClient(device) : undefined;
        const interval = process.env.OUTBOX_SEND_INTERVAL_MS;
        const delivery = createDelivery({ outbox, clientOf, ...(interval ? { intervalMs: Number(interval) } : {}) });
        handler = createOutboxApi({ outbox, delivery, clientOf, token: process.env.OUTBOX_UI_TOKEN });
    }
    return handler(method, pathname, token, body);
}
