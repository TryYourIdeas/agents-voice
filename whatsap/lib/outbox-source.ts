// Where a queued file comes from (a file of the device, or a file of a generation job), and where the request came
// from. This is the only door into the outbox for agent input.

import path from "node:path";
import { storageFromEnv } from "@jlabrada/storage";
import { createOutbox, MAX_FILE_BYTES, OutboxRefusal, type Outbox } from "./outbox.ts";
import { deviceStorage } from "./device-storage.ts";
import { resolveThreadChat } from "./thread-chat.ts";
import { tryGetWhatsAppClient } from "./whatsapp-client.ts";
import { getChatNameById } from "./chat-list.ts";

const tooLarge = () => new OutboxRefusal("The file is larger than 64 MB.");

export function outboxFromEnv(env: NodeJS.ProcessEnv = process.env): Outbox {
    // Not scoped to a device: the file tools of the agent cannot reach this directory.
    return createOutbox(storageFromEnv(env, "."), env.OUTBOX_DIR || "/s3/outbox");
}

export async function loadSource(
    config: unknown,
    file: string,
    env: NodeJS.ProcessEnv = process.env,
    fetcher: typeof fetch = fetch,
): Promise<{ name: string; data: Uint8Array }> {
    if (/^https?:\/\//i.test(file)) return loadJobFile(new URL(file), env, fetcher);

    const { storage, path: target } = deviceStorage(config, file);
    if (/^(\/s3\/)?session(\/|$)/i.test(target)) throw new OutboxRefusal("Files of the WhatsApp session cannot be shared.");
    const stats = await storage.stat(target);
    if (stats?.type !== "file") throw new OutboxRefusal(`There is no file '${file}'.`);
    if (stats.size > MAX_FILE_BYTES) throw tooLarge();
    return { name: path.posix.basename(target), data: await storage.load(target) };
}

async function loadJobFile(url: URL, env: NodeJS.ProcessEnv, fetcher: typeof fetch) {
    const server = env.GENERATION_MCP_URL && new URL(env.GENERATION_MCP_URL).origin;
    if (url.origin !== server || !url.pathname.startsWith("/files/")) {
        throw new OutboxRefusal("Only file links of the generation server can be queued. Download other files first.");
    }
    const response = await fetcher(url, { headers: { Authorization: `Bearer ${env.GENERATION_MCP_TOKEN ?? ""}` }, redirect: "error" });
    if (!response.ok) throw new OutboxRefusal(`The generation server answered ${response.status} for that file.`);
    if (Number(response.headers.get("content-length")) > MAX_FILE_BYTES) throw tooLarge();
    return { name: decodeURIComponent(path.posix.basename(url.pathname)), data: new Uint8Array(await response.arrayBuffer()) };
}

export async function originOf(threadId: string): Promise<string> {
    const chat = resolveThreadChat(threadId);
    if ("error" in chat) return chat.error === "scheduled" ? "scheduled task" : "unknown";
    if (chat.chatId.startsWith("browser-")) return "side panel";
    const client = tryGetWhatsAppClient(chat.device);
    const name = client && (await getChatNameById(client, chat.chatId).catch(() => undefined));
    return name || chat.chatId;
}
