// The outbox: messages that an agent queued and that only the user sends, from the web UI (Outbound Sharing in
// docs/domain/). One folder per message: <dir>/<device>/<id>/ with message.json and a copy of the file.

import { randomUUID } from "node:crypto";
import path from "node:path";
import { NotFound, type Storage } from "@jlabrada/storage";

export const MAX_FILE_BYTES = 64 * 1024 * 1024;

export type DeliveryResult = "not_sent" | "sent" | "failed";
export interface Delivery { recipientId: string; recipientName: string; result: DeliveryResult; at?: string; error?: string }
export interface OutboundFile { name: string; mimeType: string; size: number }
export interface OutboundMessage {
    id: string;
    device: string;
    queuedAt: string;
    queuedFrom: string;
    text?: string;
    file?: OutboundFile;
    /** History, oldest first. */
    deliveries: Delivery[];
}
export type MessageStatus = "pending" | "sent" | "partly_failed";

/** A request the outbox does not accept. The message is for the user. */
export class OutboxRefusal extends Error {}

export interface Outbox {
    queue(input: { device: string; queuedFrom: string; text?: string; file?: { name: string; data: Uint8Array } }): Promise<OutboundMessage>;
    /** Newest first, all devices. */
    list(): Promise<OutboundMessage[]>;
    get(device: string, id: string): Promise<OutboundMessage | undefined>;
    loadFile(message: OutboundMessage): Promise<Uint8Array>;
    save(message: OutboundMessage): Promise<void>;
    discard(device: string, id: string): Promise<void>;
}

const RECORD = "message.json";
const DEVICE_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MIME_TYPES: Record<string, string> = {
    png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp",
    mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm", mp3: "audio/mpeg", ogg: "audio/ogg",
    pdf: "application/pdf", txt: "text/plain", md: "text/markdown", zip: "application/zip",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

export function statusOf(message: OutboundMessage): MessageStatus {
    if (!message.deliveries.length) return "pending";
    const latest = new Map(message.deliveries.map((d) => [d.recipientId, d.result]));
    return [...latest.values()].every((result) => result === "sent") ? "sent" : "partly_failed";
}

function safeName(name: string): string {
    const base = path.posix.basename(name.replace(/\\/g, "/")) || "file";
    return base === RECORD ? `file-${base}` : base;
}

export function createOutbox(storage: Storage, dir: string, now: () => Date = () => new Date()): Outbox {
    const folder = (device: string, id: string) => `${dir}/${device}/${id}`;
    const save = async (message: OutboundMessage) => {
        await storage.save(`${folder(message.device, message.id)}/${RECORD}`, JSON.stringify(message, null, 2));
    };

    async function get(device: string, id: string): Promise<OutboundMessage | undefined> {
        if (!DEVICE_RE.test(device) || !ID_RE.test(id)) return undefined;
        try {
            return JSON.parse(Buffer.from(await storage.load(`${folder(device, id)}/${RECORD}`)).toString("utf-8"));
        } catch (err) {
            if (err instanceof NotFound) return undefined;
            if (!(err instanceof SyntaxError)) throw err;
            console.error(`[outbox] unreadable record, skipped: ${device}/${id}`);
            return undefined;
        }
    }

    return {
        async queue({ device, queuedFrom, text, file }) {
            const body = text?.trim();
            if (!body && !file) throw new OutboxRefusal("Give a text, a file, or both.");
            // The bot sends from the user's own account: it would read such a message back as a request.
            if (body && /^(@ai|!ping)/i.test(body)) throw new OutboxRefusal("The text cannot start with @ai or !ping.");
            if (file && file.data.length > MAX_FILE_BYTES) throw new OutboxRefusal("The file is larger than 64 MB.");

            const name = file && safeName(file.name);
            const message: OutboundMessage = {
                id: randomUUID(),
                device,
                queuedAt: now().toISOString(),
                queuedFrom,
                ...(body ? { text: body } : {}),
                ...(file && name
                    ? { file: { name, mimeType: MIME_TYPES[path.extname(name).slice(1).toLowerCase()] ?? "application/octet-stream", size: file.data.length } }
                    : {}),
                deliveries: [],
            };
            // The file first: a record must never point to a file that is not there.
            if (file) await storage.save(`${folder(device, message.id)}/${name}`, file.data);
            await save(message);
            return message;
        },

        async list() {
            const messages: OutboundMessage[] = [];
            for (const device of await storage.ls(dir)) {
                if (device.type !== "directory") continue;
                for (const entry of await storage.ls(`${dir}/${device.name}`)) {
                    const message = await get(device.name, entry.name);
                    if (message) messages.push(message);
                }
            }
            return messages.sort((a, b) => b.queuedAt.localeCompare(a.queuedAt));
        },

        get,
        loadFile: (message) => storage.load(`${folder(message.device, message.id)}/${message.file!.name}`),
        save,

        async discard(device, id) {
            const message = await get(device, id);
            if (!message) throw new OutboxRefusal("There is no such message.");
            if (message.deliveries.some((d) => d.result === "sent")) throw new OutboxRefusal("A message that was sent stays in the shared files.");
            if (message.file) await storage.remove(`${folder(device, id)}/${message.file.name}`);
            await storage.remove(`${folder(device, id)}/${RECORD}`);
        },
    };
}
