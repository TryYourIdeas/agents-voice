import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { callAgent, logExchange, recordExchange, BotError } from "./whatsap.ts";

let server: Server;
let received: { url?: string; body: any }[] = [];
let answer: { status: number; body?: unknown } = { status: 200 };

beforeAll(async () => {
    server = createServer(async (req, res) => {
        let raw = "";
        for await (const chunk of req) raw += chunk;
        received.push({ url: req.url, body: JSON.parse(raw) });
        res.writeHead(answer.status);
        res.end(answer.body === undefined ? undefined : JSON.stringify(answer.body));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    process.env.WHATSAP_API_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());
beforeEach(() => {
    received = [];
    answer = { status: 200, body: { reply: "olá" } };
});

describe("callAgent", () => {
    it("asks the bot and returns its reply", async () => {
        expect(await callAgent("page\n\nhi", "t1", "hi\n\npage")).toBe("olá");
        expect(received).toEqual([{ url: "/api/browser/chat", body: { message: "page\n\nhi", threadId: "t1", loggedMessage: "hi\n\npage" } }]);
    });

    it("throws the bot's error with its status", async () => {
        answer = { status: 503, body: { error: "Agent call failed" } };
        await expect(callAgent("hi", "t1", "hi")).rejects.toMatchObject({ status: 503, message: "Agent call failed" });
    });

    it("says the bot is not running when it cannot be reached", async () => {
        const url = process.env.WHATSAP_API_URL;
        process.env.WHATSAP_API_URL = "http://127.0.0.1:1";
        await expect(callAgent("hi", "t1", "hi")).rejects.toThrow(BotError);
        await expect(callAgent("hi", "t1", "hi")).rejects.toThrow(/WhatsApp bot is not running/);
        process.env.WHATSAP_API_URL = url;
    });
});

describe("the agent log", () => {
    it("sends an exchange to the bot", async () => {
        answer = { status: 204 };
        await recordExchange("t1", "Fill in", "Done");
        expect(received).toEqual([{ url: "/api/browser/log", body: { threadId: "t1", userMessage: "Fill in", reply: "Done" } }]);
    });

    it("records what a local step did, or how it failed", async () => {
        answer = { status: 204 };
        expect(await logExchange(undefined, "Add", async () => "Saved")).toBe("Saved");
        await expect(logExchange("t1", "Fill form", async () => { throw new Error("boom"); })).rejects.toThrow("boom");
        await vi.waitFor(() => expect(received.map((r) => r.body)).toEqual([
            { threadId: "side-panel", userMessage: "Add", reply: "Saved" },
            { threadId: "t1", userMessage: "Fill form", reply: "Error: boom" },
        ]));
    });

    it("never fails because logging failed", async () => {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        answer = { status: 500, body: { error: "no" } };
        await expect(recordExchange("t1", "a", "b")).resolves.toBeUndefined();
        expect(warn).toHaveBeenCalled();
        warn.mockRestore();
    });
});
