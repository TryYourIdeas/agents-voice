import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";

vi.mock("./whatsap.ts", async (original) => ({
    ...(await original<typeof import("./whatsap.ts")>()),
    callAgent: vi.fn(async (message: string) => `echo: ${message}`),
    logExchange: vi.fn(async (_thread: string | undefined, _message: string, run: () => Promise<string>) => run()),
    recordExchange: vi.fn(async () => {}),
}));

import { createApp } from "./http.ts";
import { BotError, callAgent, logExchange, recordExchange } from "./whatsap.ts";

const EXTENSION_ORIGIN = "chrome-extension://test-extension-id";

beforeEach(() => {
    vi.mocked(callAgent).mockClear();
});

describe("GET /health", () => {
    it("returns ok", async () => {
        const app = createApp({ extensionId: "test-extension-id", maxContextChars: 1000 });
        const res = await request(app).get("/health");
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ status: "ok" });
    });
});

describe("POST /api/chat", () => {
    it("rejects requests from a different origin", async () => {
        const app = createApp({ extensionId: "test-extension-id", maxContextChars: 1000 });
        const res = await request(app)
            .post("/api/chat")
            .set("Origin", "chrome-extension://some-other-id")
            .send({ message: "hi", threadId: "t1" });
        expect(res.status).toBe(403);
    });

    it("accepts requests from the configured extension origin and returns the agent's reply", async () => {
        const app = createApp({ extensionId: "test-extension-id", maxContextChars: 1000 });
        const res = await request(app)
            .post("/api/chat")
            .set("Origin", EXTENSION_ORIGIN)
            .send({ message: "hi", threadId: "t1" });
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ reply: "echo: hi" });
    });

    it("prepends formatted context to the message sent to the agent", async () => {
        const app = createApp({ extensionId: "test-extension-id", maxContextChars: 1000 });
        await request(app)
            .post("/api/chat")
            .set("Origin", EXTENSION_ORIGIN)
            .send({
                message: "review this",
                threadId: "t1",
                context: { type: "selection", text: "some page text", url: "https://example.com" },
            });
        const [sentMessage] = vi.mocked(callAgent).mock.calls[0];
        expect(sentMessage).toContain("some page text");
        expect(sentMessage).toContain("review this");
        // The log lists turns by their first characters, so what the user typed goes first.
        expect(vi.mocked(callAgent).mock.calls[0][2].startsWith("review this")).toBe(true);
    });

    it("returns 400 when message is missing", async () => {
        const app = createApp({ extensionId: "test-extension-id", maxContextChars: 1000 });
        const res = await request(app)
            .post("/api/chat")
            .set("Origin", EXTENSION_ORIGIN)
            .send({ threadId: "t1" });
        expect(res.status).toBe(400);
    });

    it("returns 400 when threadId is missing", async () => {
        const app = createApp({ extensionId: "test-extension-id", maxContextChars: 1000 });
        const res = await request(app)
            .post("/api/chat")
            .set("Origin", EXTENSION_ORIGIN)
            .send({ message: "hi" });
        expect(res.status).toBe(400);
    });

    it("returns a friendly message when the model backend is still loading (503)", async () => {
        vi.mocked(callAgent).mockRejectedValueOnce(Object.assign(new Error("Loading model"), { status: 503 }));
        const app = createApp({ extensionId: "test-extension-id", maxContextChars: 1000 });
        const res = await request(app)
            .post("/api/chat")
            .set("Origin", EXTENSION_ORIGIN)
            .send({ message: "hi", threadId: "t1" });
        expect(res.status).toBe(500);
        expect(res.body.error).toMatch(/still starting up/i);
    });

    it("returns a friendly message when the 503 is nested under .cause (LangChain MiddlewareError)", async () => {
        const cause = Object.assign(new Error("Loading model"), { status: 503 });
        vi.mocked(callAgent).mockRejectedValueOnce(Object.assign(new Error("wrapped"), { cause }));
        const app = createApp({ extensionId: "test-extension-id", maxContextChars: 1000 });
        const res = await request(app)
            .post("/api/chat")
            .set("Origin", EXTENSION_ORIGIN)
            .send({ message: "hi", threadId: "t1" });
        expect(res.status).toBe(500);
        expect(res.body.error).toMatch(/still starting up/i);
    });

    it("falls back to a generic message for other agent failures", async () => {
        vi.mocked(callAgent).mockRejectedValueOnce(new Error("boom"));
        const app = createApp({ extensionId: "test-extension-id", maxContextChars: 1000 });
        const res = await request(app)
            .post("/api/chat")
            .set("Origin", EXTENSION_ORIGIN)
            .send({ message: "hi", threadId: "t1" });
        expect(res.status).toBe(500);
        expect(res.body).toEqual({ error: "Agent call failed" });
    });
});

describe("errors from the bot", () => {
    it("shows why the bot could not be reached", async () => {
        vi.mocked(callAgent).mockRejectedValueOnce(new BotError("The WhatsApp bot is not running"));
        const app = createApp({ extensionId: "test-extension-id", maxContextChars: 1000 });
        const res = await request(app).post("/api/chat").send({ message: "hi", threadId: "t1" });
        expect(res.body.error).toBe("The WhatsApp bot is not running");
    });
});

describe("agent log", () => {
    const knowledge = { entries: async () => [], read: async () => "", add: async () => "email.md" };
    const ask = async (system: string) =>
        system.startsWith("You file")
            ? '{"filename":"email","description":"Email"}'
            : '{"questions":[{"question":"Email?","fieldIds":["f1"]}]}';
    const app = createApp({ extensionId: "x", maxContextChars: 1000, knowledge, ask });
    const logged = () => Promise.all(vi.mocked(logExchange).mock.calls.map(async ([thread, message]) => [thread, message]));

    it("records reading a form and saving a note", async () => {
        vi.mocked(logExchange).mockClear();
        const fields = [{ id: "f1", kind: "text", label: "Email" }];
        await request(app).post("/api/forms/analyze").send({ url: "https://e.com", title: "Apply", html: "<input>", fields, threadId: "t1" });
        await request(app).post("/api/knowledge").send({ text: "a@b.c" });
        expect(await logged()).toEqual([["t1", "Fill form: Apply (https://e.com)"], [undefined, "Add to database:\na@b.c"]]);
    });

    it("records an exchange that happened in the panel", async () => {
        const res = await request(app).post("/api/chat/log").send({ threadId: "t1", userMessage: "Fill in", reply: "Question 2" });
        expect(res.status).toBe(204);
        expect(recordExchange).toHaveBeenCalledWith("t1", "Fill in", "Question 2");
        expect((await request(app).post("/api/chat/log").send({ reply: "x" })).status).toBe(400);
    });
});

describe("form endpoints", () => {
    const page = { url: "u", title: "t", html: "x".repeat(20), fields: [{ id: "f1", kind: "text", label: "Email" }] };
    const knowledge = {
        entries: vi.fn(async () => []),
        read: vi.fn(async () => ""),
        add: vi.fn(async () => "email.md"),
    };
    const ask = vi.fn(async (system: string, _user: string) =>
        system.startsWith("You file")
            ? '{"filename":"email","description":"Email"}'
            : '{"questions":[{"question":"Email?","fieldIds":["f1"]}]}'
    );
    const app = () =>
        createApp({ extensionId: "test-extension-id", maxContextChars: 10, maxFormHtmlChars: 5, knowledge, ask });

    it("returns the form's questions and says when the page was cut", async () => {
        const res = await request(app()).post("/api/forms/analyze").set("Origin", EXTENSION_ORIGIN).send(page);
        expect(res.status).toBe(200);
        expect(res.body.truncated).toBe(true);
        expect(res.body.questions[0]).toMatchObject({ question: "Email?", fieldIds: ["f1"], answer: null });
        expect(ask.mock.calls[0][1].endsWith("HTML:\nxxxxx")).toBe(true);
    });

    it("rejects a form without fields and another origin", async () => {
        const empty = await request(app()).post("/api/forms/analyze").send({ ...page, fields: [] });
        expect(empty.status).toBe(400);
        const foreign = await request(app()).post("/api/knowledge").set("Origin", "https://evil.example").send({ text: "x" });
        expect(foreign.status).toBe(403);
    });

    it("saves a note", async () => {
        const res = await request(app()).post("/api/knowledge").set("Origin", EXTENSION_ORIGIN).send({ text: "a@b.c" });
        expect(res.body).toEqual({ path: "email.md", description: "Email" });
        expect(knowledge.add).toHaveBeenCalledWith("a@b.c", "email", "Email");
        expect((await request(app()).post("/api/knowledge").send({ text: "  " })).status).toBe(400);
    });
});
