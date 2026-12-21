import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { effectScope, ref } from "vue";
import { describeRun, usePostProposal } from "./usePostProposal.ts";
import type { ChatMessage } from "./useChat.ts";

const proposal = { id: "p1", name: "topic", prompt: "Write X", animated: false, publish: true };
let responses: Record<string, (body: any) => { status?: number; body?: unknown }>;
let calls: { path: string; body: any }[];

beforeEach(() => {
    vi.useFakeTimers();
    calls = [];
    responses = {};
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
        const path = new URL(url).pathname;
        const body = JSON.parse(init.body as string);
        calls.push({ path, body });
        const { status = 200, body: out = {} } = responses[path]?.(body) ?? {};
        return { ok: status < 300, status, json: async () => out };
    });
});
afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

function setup() {
    const messages = ref<ChatMessage[]>([]);
    const scope = effectScope();
    const post = scope.run(() => usePostProposal("http://s", messages))!;
    return { post, messages, scope };
}

describe("usePostProposal", () => {
    it("shows the proposal the server holds and starts nothing", async () => {
        responses["/api/post/state"] = () => ({ body: { proposal } });
        const { post } = setup();
        await post.refresh();
        expect(post.proposal.value).toEqual(proposal);
        expect(calls.map((c) => c.path)).toEqual(["/api/post/state"]);
    });

    it("starts the run only on confirm, sending the proposal id and the publish choice", async () => {
        responses["/api/post/state"] = () => ({ body: { proposal } });
        responses["/api/post/confirm"] = () => ({ body: { run: { name: "topic", animated: false, status: "running" } } });
        const { post, messages } = setup();
        await post.refresh();
        await post.confirm(false);
        expect(calls.find((c) => c.path === "/api/post/confirm")!.body).toMatchObject({ proposalId: "p1", publish: false });
        expect(post.proposal.value).toBeUndefined();
        expect(post.run.value?.status).toBe("running");
        expect(messages.value[0].text).toContain('Started "topic"');
    });

    it("polls until the run ends, then reports the result in the chat", async () => {
        responses["/api/post/state"] = () => ({ body: { proposal } });
        responses["/api/post/confirm"] = () => ({ body: { run: { name: "topic", animated: false, status: "running" } } });
        const { post, messages } = setup();
        await post.refresh();
        await post.confirm(true);
        responses["/api/post/state"] = () => ({
            body: { run: { name: "topic", animated: false, status: "succeeded", result: { title: "T", slug: "t-1", published: true, files: [{ name: "post.md", url: "x" }] } } },
        });
        await vi.advanceTimersByTimeAsync(5000);
        expect(post.run.value).toBeUndefined();
        expect(messages.value.at(-1)!.text).toContain('post "T" is ready');
        expect(messages.value.at(-1)!.text).toContain("Published as a draft: yes");
    });

    it("says why a confirmation was refused (expired, another post running)", async () => {
        responses["/api/post/state"] = () => ({ body: { proposal } });
        responses["/api/post/confirm"] = () => ({ status: 404, body: { error: "That proposal expired" } });
        const { post, messages } = setup();
        await post.refresh();
        await post.confirm(true);
        expect(messages.value.at(-1)!.text).toBe("Could not start the post: That proposal expired");
        expect(post.proposal.value).toBeUndefined();
    });

    it("cancel tells the server and clears the proposal", async () => {
        responses["/api/post/state"] = () => ({ body: { proposal } });
        const { post } = setup();
        await post.refresh();
        await post.discard();
        expect(post.proposal.value).toBeUndefined();
        expect(calls.at(-1)).toMatchObject({ path: "/api/post/discard", body: { proposalId: "p1" } });
    });

    it("stops polling when its scope ends", async () => {
        responses["/api/post/state"] = () => ({ body: { run: { name: "t", animated: false, status: "running" } } });
        const { post, scope } = setup();
        await post.refresh();
        scope.stop();
        calls.length = 0;
        await vi.advanceTimersByTimeAsync(20000);
        expect(calls).toEqual([]);
    });
});

describe("describeRun", () => {
    it("never claims an animation was published", () => {
        const text = describeRun({ name: "n", animated: true, status: "succeeded", result: { published: false, files: [] } });
        expect(text).toContain("Animations are never published.");
    });
    it("gives the error of a failed run", () => {
        expect(describeRun({ name: "n", animated: false, status: "failed", result: { published: false, files: [], error: "boom" } })).toContain("boom");
    });
});
