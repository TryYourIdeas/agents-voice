// The side panel chats with the WhatsApp bot's agent, through the bot's internal API (whatsap/browser-api.ts).
// The bot also keeps the agent log, so exchanges handled here are sent to it.

import { request } from "node:http";
import type { Announcer } from "./job-check.ts";

export class BotError extends Error {
    readonly status?: number;
    constructor(message: string, status?: number) {
        super(message);
        this.status = status;
    }
}

// node:http rather than fetch: fetch gives up after 5 minutes, and a local model can take longer.
function post(path: string, body: unknown, headers: Record<string, string> = {}): Promise<any> {
    const url = new URL(path, process.env.WHATSAP_API_URL || "http://localhost:3401");
    return new Promise((resolve, reject) => {
        const req = request(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers } }, (res) => {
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

/** A post the agent proposed (shown for the user to confirm) and the run a confirmation started. */
export interface PostState {
    proposal?: { id: string; name: string; prompt: string; animated: boolean; publish: boolean };
    run?: {
        name: string;
        animated: boolean;
        status: "running" | "succeeded" | "failed";
        progress?: { index: number; total: number; label: string | null; detail?: string };
        result?: { title?: string; slug?: string; published: boolean; files: { name: string; url: string }[]; error?: string };
    };
}

export const getPostState = (threadId: string): Promise<PostState> => post("/api/browser/post/state", { threadId });
/** The user pressed Confirm: the bot starts the pipeline. `publish: false` lets the user switch publishing off. */
export const confirmPost = (threadId: string, proposalId: string, publish?: boolean): Promise<{ run: PostState["run"] }> =>
    post("/api/browser/post/confirm", { threadId, proposalId, publish });
export const discardPost = (threadId: string, proposalId: string): Promise<void> => post("/api/browser/post/discard", { threadId, proposalId });

// The bot sends the announcements of the job watches; it decides who gets them.
const jobsToken = () => ({ "x-jobs-token": process.env.JOBS_ANNOUNCE_TOKEN ?? "" });
export const jobAnnouncer: Announcer = {
    email: (announcement) => post("/api/jobs/email", announcement, jobsToken()),
    post: async (job) => (await post("/api/jobs/post", { job }, jobsToken())).result,
};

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
