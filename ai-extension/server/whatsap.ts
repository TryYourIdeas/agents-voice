// The side panel chats with the WhatsApp bot's agent, through the bot's internal API (whatsap/browser-api.ts).
// The bot also keeps the agent log, so exchanges handled here are sent to it.

import { request } from "node:http";

export class BotError extends Error {
    readonly status?: number;
    constructor(message: string, status?: number) {
        super(message);
        this.status = status;
    }
}

// node:http rather than fetch: fetch gives up after 5 minutes, and a local model can take longer.
function post(path: string, body: unknown): Promise<any> {
    const url = new URL(path, process.env.WHATSAP_API_URL || "http://localhost:4001");
    return new Promise((resolve, reject) => {
        const req = request(url, { method: "POST", headers: { "Content-Type": "application/json" } }, (res) => {
            let raw = "";
            res.setEncoding("utf-8");
            res.on("data", (chunk) => (raw += chunk));
            res.on("end", () => {
                let data: any;
                try {
                    data = raw ? JSON.parse(raw) : undefined;
                } catch {
                    data = undefined;
                }
                const status = res.statusCode ?? 500;
                if (status < 300) resolve(data);
                else reject(new BotError(data?.error ?? `The WhatsApp bot answered ${status}`, status));
            });
            res.on("error", reject);
        });
        req.on("error", (err) => reject(new BotError(`The WhatsApp bot is not running (${url.host}: ${err.message})`)));
        req.end(JSON.stringify(body));
    });
}

export async function callAgent(message: string, threadId: string, loggedMessage: string): Promise<string> {
    const data = await post("/api/browser/chat", { message, threadId, loggedMessage });
    return data.reply;
}

/** Writes one exchange to the agent log. A log that cannot be written must not fail what it records. */
export async function recordExchange(threadId: string | undefined, userMessage: string, reply: string): Promise<void> {
    try {
        await post("/api/browser/log", { threadId: threadId ?? "side-panel", userMessage, reply });
    } catch (err: any) {
        console.warn("[ai-extension] could not record in the agent log:", err.message);
    }
}

/** Runs a step handled here (form, database) and records it. */
export async function logExchange(threadId: string | undefined, userMessage: string, run: () => Promise<string>): Promise<string> {
    let reply: string;
    try {
        reply = await run();
    } catch (err: any) {
        void recordExchange(threadId, userMessage, `Error: ${err.message}`);
        throw err;
    }
    void recordExchange(threadId, userMessage, reply);
    return reply;
}
