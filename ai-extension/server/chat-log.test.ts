import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import request from "supertest";
import { openLogsDb, resetLogsDb, logEvent } from "langchain-agent-kit";

vi.mock("./agent.ts", () => ({
    callAgent: vi.fn(async (message: string) => {
        logEvent({ kind: "model", content: "thought about it" });
        if (message.endsWith("boom")) throw new Error("boom");
        return "the reply";
    }),
}));

import { createApp } from "./http.ts";

const knowledge = { entries: async () => [], read: async () => "", add: async () => "email.md" };
const ask = async (system: string) =>
    system.startsWith("You file")
        ? '{"filename":"email","description":"Email"}'
        : '{"questions":[{"question":"Email?","fieldIds":["f1"]}]}';
const app = createApp({ extensionId: "x", maxContextChars: 1000, knowledge, ask });
const rows = (sql: string) => openLogsDb()!.prepare(sql).all() as Record<string, any>[];

beforeAll(() => {
    process.env.AGENT_LOGS_ENABLED = "true";
    process.env.AGENT_LOGS_DB = ":memory:";
});
beforeEach(() => resetLogsDb());

describe("agent log", () => {
    it("records a chat exchange, its model calls and the typed message before the page context", async () => {
        await request(app).post("/api/chat").send({
            message: "review this",
            threadId: "t1",
            context: { type: "selection", text: "some text", url: "https://example.com" },
        });

        const [turn] = rows("SELECT * FROM turns");
        expect(turn).toMatchObject({ agent: "ai-extension", thread_id: "t1", source: "chat", final_response: "the reply", status: "ok" });
        expect(turn.user_message.startsWith("review this")).toBe(true);
        expect(turn.user_message).toContain("some text");
        expect(rows("SELECT content, turn_id FROM events")).toEqual([{ content: "thought about it", turn_id: turn.id }]);
    });

    it("records a failed chat exchange", async () => {
        await request(app).post("/api/chat").send({ message: "boom", threadId: "t1" });
        expect(rows("SELECT status FROM turns")).toEqual([{ status: "error" }]);
    });

    it("records reading a form and saving a note", async () => {
        const fields = [{ id: "f1", kind: "text", label: "Email" }];
        await request(app).post("/api/forms/analyze").send({ url: "https://e.com", title: "Apply", html: "<input>", fields });
        await request(app).post("/api/knowledge").send({ text: "a@b.c" });

        const turns = rows("SELECT user_message, final_response FROM turns ORDER BY id");
        expect(turns[0].user_message).toBe("Fill form: Apply (https://e.com)");
        expect(turns[0].final_response).toContain("Email? → (no answer found)");
        expect(turns[1]).toEqual({ user_message: "Add to database:\na@b.c", final_response: "Saved as email.md" });
    });

    it("records an exchange that happened in the panel", async () => {
        const res = await request(app).post("/api/chat/log").send({ threadId: "t1", userMessage: "Fill in", reply: "Question 2" });
        expect(res.status).toBe(204);
        expect(rows("SELECT user_message, final_response FROM turns")).toEqual([{ user_message: "Fill in", final_response: "Question 2" }]);
        expect((await request(app).post("/api/chat/log").send({ reply: "x" })).status).toBe(400);
    });
});
