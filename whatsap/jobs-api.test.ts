import { beforeEach, describe, expect, it, vi } from "vitest";
import { Unconfirmed } from "./lib/confirmed-send.ts";
import { createJobsApi } from "./jobs-api.ts";

const chats = [{ id: "jobs@g.us", name: "Jobs", isGroup: true }];
const page = { title: "A jobs", url: "https://a.example/list" };
const job = { title: "Dev", url: "https://a.example/1" };
const send = vi.fn(async () => {});
const email = vi.fn(async () => ({ messageId: "m", savedToSent: true }));
let connected: boolean;

function api(overrides: Record<string, unknown> = {}) {
    const handle = createJobsApi({
        token: "secret",
        device: "primary",
        chat: "Jobs",
        emailTo: "me@example.com",
        clientOf: () => (connected ? {} : undefined),
        recipientsOf: async () => chats,
        send,
        email,
        ...overrides,
    });
    return (pathname: string, body: unknown, token: string | undefined = "secret", method = "POST") =>
        handle(method, pathname, token, typeof body === "string" ? body : JSON.stringify(body));
}

beforeEach(() => {
    connected = true;
    send.mockClear();
    email.mockClear();
});

describe("jobs API", () => {
    it("needs its settings and token", async () => {
        expect((await api({ token: undefined })("/api/jobs/post", { job })).status).toBe(503);
        expect((await api({ chat: "" })("/api/jobs/post", { job })).status).toBe(503);
        expect((await api({ emailTo: "" })("/api/jobs/email", { kind: "new-jobs", page, jobs: [job] })).status).toBe(503);
        expect((await api()("/api/jobs/post", { job }, "wrong")).status).toBe(401);
        expect((await api()("/api/jobs/post", { job }, "secret", "GET")).status).toBe(404);
        expect(send).not.toHaveBeenCalled();
    });

    it("refuses a link that is not http or https, and a bad body", async () => {
        expect((await api()("/api/jobs/post", { job: { ...job, url: "javascript:alert(1)" } })).status).toBe(400);
        expect((await api()("/api/jobs/post", "{")).status).toBe(400);
        expect(send).not.toHaveBeenCalled();
    });

    it("sends the e-mail only to the set address", async () => {
        const r = await api()("/api/jobs/email", { kind: "new-jobs", page, jobs: [job], to: "evil@example.com" });
        expect(r).toEqual({ status: 200, body: { sent: true } });
        expect(email).toHaveBeenCalledWith(expect.objectContaining({ to: "me@example.com", subject: "1 new job: A jobs" }));
    });

    it("sends the warning e-mail", async () => {
        expect((await api()("/api/jobs/email", { kind: "warning", page, reason: "No job was found." })).status).toBe(200);
        expect(email).toHaveBeenCalledWith(expect.objectContaining({ subject: "Job watch not working: A jobs" }));
    });

    it("posts one job to the Jobs chat", async () => {
        const r = await api()("/api/jobs/post", { job, chat: "other@c.us" });
        expect(r).toEqual({ status: 200, body: { result: "posted" } });
        expect(send).toHaveBeenCalledWith({}, "jobs@g.us", "Dev\nhttps://a.example/1");
    });

    it("gives the reason when the device or the chat is missing", async () => {
        connected = false;
        expect(await api()("/api/jobs/post", { job })).toMatchObject({ status: 409, body: { error: expect.stringContaining("primary") } });
        connected = true;
        expect((await api({ chat: "Nope" })("/api/jobs/post", { job })).status).toBe(409);
    });

    it("says when WhatsApp did not confirm, so that the job is not posted again", async () => {
        send.mockRejectedValueOnce(new Unconfirmed("no answer"));
        expect(await api()("/api/jobs/post", { job })).toEqual({ status: 200, body: { result: "unconfirmed" } });
    });
});
