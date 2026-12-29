// Job announcements on the internal API, for ai-extension-server. Every call needs the header x-jobs-token: the
// agent's tools can reach the internal API too. The recipients are settings, never part of a request.
//
//   POST /api/jobs/email  {kind: "new-jobs", page, jobs} | {kind: "warning", page, reason}  -> {sent: true}
//   POST /api/jobs/post   {job}  -> {result: "posted" | "unconfirmed"}

import { z } from "zod";
import { apiError, sameToken, type ApiResponse } from "./lib/api-token.ts";
import { listRecipients } from "./lib/chat-list.ts";
import { sendConfirmed, Unconfirmed } from "./lib/confirmed-send.ts";
import { getDeviceStatus } from "./lib/device-status.ts";
import { findJobsChat, jobMessage, newJobsEmail, warningEmail } from "./lib/job-announcement.ts";
import { tryGetWhatsAppClient } from "./lib/whatsapp-client.ts";
import { deliverEmail } from "./lib/yahoo-mail.ts";

const webUrl = z.url({ protocol: /^https?$/ }).transform((url) => new URL(url).href);
const pageSchema = z.object({ title: z.string(), url: webUrl });
const jobSchema = z.object({
    title: z.string().min(1),
    url: webUrl,
    publishDate: z.string().optional(),
    salaryRange: z.string().optional(),
    jobType: z.string().optional(),
});
const emailSchema = z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("new-jobs"), page: pageSchema, jobs: z.array(jobSchema).min(1) }),
    z.object({ kind: z.literal("warning"), page: pageSchema, reason: z.string() }),
]);
const postSchema = z.object({ job: jobSchema });

export function createJobsApi({ token, device, chat, emailTo, clientOf, recipientsOf = listRecipients, send = sendConfirmed, email = deliverEmail }: {
    token: string | undefined;
    device: string | undefined;
    chat: string | undefined;
    emailTo: string | undefined;
    clientOf: (device: string) => any | undefined;
    recipientsOf?: typeof listRecipients;
    send?: typeof sendConfirmed;
    email?: typeof deliverEmail;
}) {
    function parse<T>(schema: z.ZodType<T>, rawBody: string): T | undefined {
        try {
            return schema.parse(JSON.parse(rawBody));
        } catch {
            return undefined;
        }
    }

    async function sendEmail(rawBody: string): Promise<ApiResponse> {
        if (!emailTo) return apiError(503, "JOBS_EMAIL_TO is not set.");
        const body = parse(emailSchema, rawBody);
        if (!body) return apiError(400, "Give kind, page and jobs or reason. Links must be http or https.");
        const message = body.kind === "new-jobs" ? newJobsEmail(body.page, body.jobs) : warningEmail(body.page, body.reason);
        await email({ to: emailTo, ...message, isReply: false });
        return { status: 200, body: { sent: true } };
    }

    async function post(rawBody: string): Promise<ApiResponse> {
        if (!device || !chat) return apiError(503, "JOBS_DEVICE and JOBS_CHAT are not set.");
        const body = parse(postSchema, rawBody);
        if (!body) return apiError(400, "Give job with a title and an http or https url.");
        const client = clientOf(device);
        if (!client) return apiError(409, `The device '${device}' is not connected.`);
        let chatId: string;
        try {
            chatId = findJobsChat(await recipientsOf(client), chat).id;
        } catch (err) {
            return apiError(409, (err as Error).message);
        }
        try {
            await send(client, chatId, jobMessage(body.job));
        } catch (err) {
            if (!(err instanceof Unconfirmed)) throw err;
            return { status: 200, body: { result: "unconfirmed" } };
        }
        return { status: 200, body: { result: "posted" } };
    }

    return async (method: string, pathname: string, givenToken: string | undefined, rawBody: string): Promise<ApiResponse> => {
        if (!token) return apiError(503, "JOBS_ANNOUNCE_TOKEN is not set.");
        if (!sameToken(givenToken, token)) return apiError(401, "Wrong token.");
        try {
            if (method === "POST" && pathname === "/api/jobs/email") return await sendEmail(rawBody);
            if (method === "POST" && pathname === "/api/jobs/post") return await post(rawBody);
            return apiError(404, "Not found.");
        } catch (err) {
            console.error("[jobs] request failed:", err);
            return apiError(500, "The request failed.");
        }
    };
}

/** The handler of the running bot. */
export function handleJobsRequest(method: string, pathname: string, token: string | undefined, body: string): Promise<ApiResponse> {
    const env = process.env;
    return createJobsApi({
        token: env.JOBS_ANNOUNCE_TOKEN,
        device: env.JOBS_DEVICE,
        chat: env.JOBS_CHAT,
        emailTo: env.JOBS_EMAIL_TO,
        clientOf: (device) => (getDeviceStatus(device)?.state === "connected" ? tryGetWhatsAppClient(device) : undefined),
    })(method, pathname, token, body);
}
