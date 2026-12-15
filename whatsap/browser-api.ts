// browser-api.ts
//
// The internal API's routes for the Chrome side panel, called by ai-extension-server over the Docker network:
//   POST /api/browser/chat  {threadId, message, loggedMessage?} -> {reply}
//   POST /api/browser/log   {threadId, userMessage, reply}      -> 204  (exchanges the panel handled itself)

import { z } from "zod";
import { callBrowserAgent, logBrowserExchange } from "./browser-agent.ts";
import { listDeviceNames } from "./lib/devices.ts";

// No ":" — the id becomes part of a thread id that is parsed by its colons.
const threadId = z.string().regex(/^[A-Za-z0-9-]{1,64}$/);
const chatSchema = z.object({ threadId, message: z.string().min(1), loggedMessage: z.string().optional() });
const logSchema = z.object({ threadId, userMessage: z.string().min(1), reply: z.string() });

export interface BrowserResponse {
    status: number;
    body?: { reply: string } | { error: string };
}

function parse<T>(schema: z.ZodType<T>, raw: string): T | undefined {
    try {
        return schema.parse(JSON.parse(raw));
    } catch {
        return undefined;
    }
}

export async function handleBrowserRequest(pathname: string, raw: string): Promise<BrowserResponse> {
    if (pathname === "/api/browser/log") {
        const entry = parse(logSchema, raw);
        if (!entry) return { status: 400, body: { error: "Invalid request" } };
        await logBrowserExchange(entry.threadId, entry.userMessage, entry.reply);
        return { status: 204 };
    }
    if (pathname !== "/api/browser/chat") return { status: 404, body: { error: "Not found" } };

    const request = parse(chatSchema, raw);
    if (!request) return { status: 400, body: { error: "Invalid request" } };
    const device = process.env.BROWSER_DEVICE || "primary";
    if (!listDeviceNames().includes(device)) {
        return { status: 500, body: { error: `No device '${device}': set BROWSER_DEVICE to one of the bot's devices` } };
    }
    try {
        return { status: 200, body: { reply: await callBrowserAgent(device, request.threadId, request.message, request.loggedMessage) } };
    } catch (err: any) {
        console.error(`[browser] [${device}] chat failed:`, err);
        const status = (err?.status ?? err?.cause?.status) === 503 ? 503 : 500;
        return { status, body: { error: "Agent call failed" } };
    }
}
