// Where a queued file comes from (a file of the device, a file of a generation job, or an output of generate-posts),
// and where the request came from. This is the only door into the outbox for agent input.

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
    if (/^https?:\/\//i.test(file)) return loadLink(new URL(file), env, fetcher);

    const { storage, path: target } = deviceStorage(config, file);
    if (/^(\/s3\/)?session(\/|$)/i.test(target)) throw new OutboxRefusal("Files of the WhatsApp session cannot be shared.");
    const stats = await storage.stat(target);
    if (stats?.type !== "file") throw new OutboxRefusal(`There is no file '${file}'.`);
    if (stats.size > MAX_FILE_BYTES) throw tooLarge();
    return { name: path.posix.basename(target), data: await storage.load(target) };
}

/** The only links that are read, each with the token of its server. */
const LINK_SOURCES = [
    { url: "GENERATION_MCP_URL", path: "/files/", token: "GENERATION_MCP_TOKEN" },
    { url: "GENERATE_POSTS_URL", path: "/api/v1/outputs/", token: "GENERATE_POSTS_API_TOKEN" },
];

async function loadLink(url: URL, env: NodeJS.ProcessEnv, fetcher: typeof fetch) {
    // `url` is normalized: a `..` cannot leave the allowed path.
    const source = LINK_SOURCES.find((s) => env[s.url] && url.origin === new URL(env[s.url]!).origin && url.pathname.startsWith(s.path));
    if (!source) {
        throw new OutboxRefusal("Only file links of the generation server or of generate-posts can be queued. Download other files first.");
    }
    const response = await fetcher(url, { headers: { Authorization: `Bearer ${env[source.token] ?? ""}` }, redirect: "error" });
    if (!response.ok) throw new OutboxRefusal(`The server answered ${response.status} for that file.`);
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
