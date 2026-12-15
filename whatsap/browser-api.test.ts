import { describe, it, expect, vi, afterEach } from "vitest";

process.env.AGENT_LOGS_ENABLED = "false";

vi.mock("./browser-agent.ts", () => ({
    callBrowserAgent: vi.fn(async (_d: string, _t: string, message: string) => `echo: ${message}`),
    logBrowserExchange: vi.fn(async () => {}),
}));

const { handleBrowserRequest } = await import("./browser-api.ts");
const { callBrowserAgent, logBrowserExchange } = await import("./browser-agent.ts");

const chat = (body: object) => handleBrowserRequest("/api/browser/chat", JSON.stringify(body));

afterEach(() => {
    vi.clearAllMocks();
    delete process.env.BROWSER_DEVICE;
});

describe("browser API", () => {
    it("answers a chat message with the agent of the primary device", async () => {
        const res = await chat({ threadId: "t-1", message: "hi", loggedMessage: "hi (logged)" });
        expect(res).toEqual({ status: 200, body: { reply: "echo: hi" } });
        expect(callBrowserAgent).toHaveBeenCalledWith("primary", "t-1", "hi", "hi (logged)");
    });

    it("rejects a thread id that could forge another conversation", async () => {
        expect((await chat({ threadId: "x:scheduled:y", message: "hi" })).status).toBe(400);
        expect((await chat({ message: "hi" })).status).toBe(400);
        expect((await handleBrowserRequest("/api/browser/chat", "not json")).status).toBe(400);
        expect(callBrowserAgent).not.toHaveBeenCalled();
    });

    it("says so when the configured device does not exist", async () => {
        process.env.BROWSER_DEVICE = "nope";
        const res = await chat({ threadId: "t-1", message: "hi" });
        expect(res.status).toBe(500);
        expect((res.body as any).error).toContain("BROWSER_DEVICE");
    });

    it("passes on a 503 from a model that is still loading", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.mocked(callBrowserAgent).mockRejectedValueOnce(Object.assign(new Error("wrapped"), { cause: { status: 503 } }));
        expect((await chat({ threadId: "t-1", message: "hi" })).status).toBe(503);
    });

    it("records an exchange the panel handled itself", async () => {
        const res = await handleBrowserRequest("/api/browser/log", JSON.stringify({ threadId: "t-1", userMessage: "Fill in", reply: "Done" }));
        expect(res.status).toBe(204);
        expect(logBrowserExchange).toHaveBeenCalledWith("t-1", "Fill in", "Done");
    });
});
