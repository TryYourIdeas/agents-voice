import { describe, it, expect, vi, afterEach } from "vitest";

process.env.AGENT_LOGS_ENABLED = "false";

vi.mock("./browser-agent.ts", () => ({
    callBrowserAgent: vi.fn(async (_d: string, _t: string, message: string) => `echo: ${message}`),
    logBrowserExchange: vi.fn(async () => {}),
}));

// The real list comes from devices/, which is private and not in git: the test must not depend on it.
vi.mock("./lib/devices.ts", async (orig) => ({ ...(await orig<object>()), listDeviceNames: () => ["primary"] }));

const { handleBrowserRequest } = await import("./browser-api.ts");
const { callBrowserAgent, logBrowserExchange } = await import("./browser-agent.ts");

const chat = (body: object) => handleBrowserRequest("/api/browser/chat", JSON.stringify(body));

const { setPendingPost, resetPendingPost, getPendingPost } = await import("./lib/pending-post.ts");
const { resetPostRuns } = await import("./lib/post-runs.ts");
vi.mock("./lib/generate-posts-api.ts", async (orig) => ({
    ...(await orig<object>()),
    generatePost: vi.fn(async () => ({ ok: true, published: true, title: "T", slug: "t-1", files: [], logTail: "" })),
}));
const post = (action: string, body: object) => handleBrowserRequest(`/api/browser/post/${action}`, JSON.stringify(body));

afterEach(() => {
    resetPendingPost();
    resetPostRuns();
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

    describe("post proposals", () => {
        const propose = () => setPendingPost("primary:browser-t-1", { name: "topic", prompt: "Write X" });

        it("shows the pending proposal without its internals", async () => {
            const p = propose();
            const res = await post("state", { threadId: "t-1" });
            expect(res).toEqual({ status: 200, body: { proposal: { id: p.id, name: "topic", prompt: "Write X", animated: false, publish: true }, run: undefined } });
            expect(((await post("state", { threadId: "other" })).body as any).proposal).toBeUndefined();
        });

        it("starts the run only for the proposal the user confirmed, once", async () => {
            const p = propose();
            expect((await post("confirm", { threadId: "t-1", proposalId: "forged" })).status).toBe(404);
            expect(getPendingPost("primary:browser-t-1")).toBeDefined();
            const res = await post("confirm", { threadId: "t-1", proposalId: p.id });
            expect(res.status).toBe(202);
            expect((res.body as any).run).toMatchObject({ name: "topic", animated: false });
            expect((await post("confirm", { threadId: "t-1", proposalId: p.id })).status).toBe(404);
        });

        it("lets the user switch publishing off", async () => {
            const { generatePost } = await import("./lib/generate-posts-api.ts");
            const p = propose();
            await post("confirm", { threadId: "t-1", proposalId: p.id, publish: false });
            expect(generatePost).toHaveBeenCalledWith(expect.objectContaining({ publish: false }));
        });

        it("discards a proposal", async () => {
            const p = propose();
            expect((await post("discard", { threadId: "t-1", proposalId: p.id })).status).toBe(204);
            expect(getPendingPost("primary:browser-t-1")).toBeUndefined();
        });

        it("rejects malformed requests", async () => {
            expect((await post("confirm", { threadId: "t-1" })).status).toBe(400);
            expect((await post("state", { threadId: "a:b" })).status).toBe(400);
            expect((await handleBrowserRequest("/api/browser/post/other", "{}")).status).toBe(404);
        });
    });
});
