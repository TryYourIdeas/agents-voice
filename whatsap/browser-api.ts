// browser-api.ts
//
// The internal API's routes for the Chrome side panel, called by ai-extension-server over the Docker network:
//   POST /api/browser/chat  {threadId, message, loggedMessage?} -> {reply}
//   POST /api/browser/log   {threadId, userMessage, reply}      -> 204  (exchanges the panel handled itself)
//   POST /api/browser/post/state   {threadId}                   -> {proposal?, run?}  (a post the agent proposed, or its run)
//   POST /api/browser/post/confirm {threadId, proposalId, publish?} -> 202 {run}  (the user pressed Confirm: starts the pipeline)
//   POST /api/browser/post/discard {threadId, proposalId}       -> 204

import { z } from "zod";
import { callBrowserAgent, logBrowserExchange } from "./browser-agent.ts";
import { listDeviceNames } from "./lib/devices.ts";
import { getPendingPost, pendingPostKey, takePendingPost, type PostProposal } from "./lib/pending-post.ts";
import { getPostRun, startPostRun, type PostRun } from "./lib/post-runs.ts";

// No ":" — the id becomes part of a thread id that is parsed by its colons.
const threadId = z.string().regex(/^[A-Za-z0-9-]{1,64}$/);
const chatSchema = z.object({ threadId, message: z.string().min(1), loggedMessage: z.string().optional() });
const logSchema = z.object({ threadId, userMessage: z.string().min(1), reply: z.string() });

const postSchema = z.object({ threadId });
const confirmSchema = z.object({ threadId, proposalId: z.string().min(1), publish: z.boolean().optional() });
const discardSchema = z.object({ threadId, proposalId: z.string().min(1) });

type PublicProposal = Pick<PostProposal, "id" | "name" | "prompt" | "animated" | "publish">;
export interface PostState {
    proposal?: PublicProposal;
    run?: PostRun;
}

export interface BrowserResponse {
    status: number;
    body?: { reply: string } | { error: string } | PostState | { run: PostRun };
}

const device = () => process.env.BROWSER_DEVICE || "primary";
/** The agent's chat id for a panel session; the same one post_propose derives from the thread id. */
const postKey = (id: string) => pendingPostKey(device(), `browser-${id}`);
const publicProposal = ({ id, name, prompt, animated, publish }: PostProposal): PublicProposal => ({ id, name, prompt, animated, publish });

async function handlePostRequest(pathname: string, raw: string): Promise<BrowserResponse> {
    if (pathname === "/api/browser/post/state") {
        const req = parse(postSchema, raw);
        if (!req) return { status: 400, body: { error: "Invalid request" } };
        const key = postKey(req.threadId);
        const proposal = getPendingPost(key);
        return { status: 200, body: { proposal: proposal && publicProposal(proposal), run: getPostRun(key) } };
    }
    if (pathname === "/api/browser/post/confirm") {
        const req = parse(confirmSchema, raw);
        if (!req) return { status: 400, body: { error: "Invalid request" } };
        const key = postKey(req.threadId);
        // Only this exact proposal, as the user saw it. The user may switch publishing off, never on for an animation.
        const proposal = takePendingPost(key, req.proposalId);
        if (!proposal) return { status: 404, body: { error: "That proposal expired or was replaced. Ask for the post again." } };
        const publish = proposal.publish && req.publish !== false;
        try {
            return { status: 202, body: { run: startPostRun(key, { ...proposal, publish }) } };
        } catch (err: any) {
            return { status: 409, body: { error: err.message } };
        }
    }
    const req = parse(discardSchema, raw);
    if (!req) return { status: 400, body: { error: "Invalid request" } };
    takePendingPost(postKey(req.threadId), req.proposalId);
    return { status: 204 };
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
    if (pathname.startsWith("/api/browser/post/") && ["state", "confirm", "discard"].includes(pathname.split("/").pop()!)) {
        return handlePostRequest(pathname, raw);
    }
    if (pathname !== "/api/browser/chat") return { status: 404, body: { error: "Not found" } };

    const request = parse(chatSchema, raw);
    if (!request) return { status: 400, body: { error: "Invalid request" } };
    if (!listDeviceNames().includes(device())) {
        return { status: 500, body: { error: `No device '${device()}': set BROWSER_DEVICE to one of the bot's devices` } };
    }
    try {
        return { status: 200, body: { reply: await callBrowserAgent(device(), request.threadId, request.message, request.loggedMessage) } };
    } catch (err: any) {
        console.error(`[browser] [${device()}] chat failed:`, err);
        const status = (err?.status ?? err?.cause?.status) === 503 ? 503 : 500;
        return { status, body: { error: "Agent call failed" } };
    }
}
