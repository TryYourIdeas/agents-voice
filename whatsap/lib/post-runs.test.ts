import { describe, it, expect, beforeEach, vi } from "vitest";
import { getPostRun, isPostRunning, resetPostRuns, startPostRun } from "./post-runs.ts";
import type { PostProposal } from "./pending-post.ts";

const proposal: PostProposal = { id: "1", name: "topic", prompt: "P", animated: false, publish: true, createdAt: 0 };
const ok = { ok: true, published: true, title: "T", slug: "t-1", files: [{ name: "post.md", url: "http://x/post.md" }], logTail: "" };
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(resetPostRuns);

describe("post runs", () => {
    it("passes the proposal to the pipeline and records progress and the result", async () => {
        const generate = vi.fn(async (o: any) => {
            o.onProgress({ index: 2, total: 9, label: "Write post", percent: 20 });
            return ok;
        });
        const run = startPostRun("d:c", proposal, generate as any);
        expect(run.status).toBe("running");
        expect(generate).toHaveBeenCalledWith(expect.objectContaining({ name: "topic", prompt: "P", publish: true, animated: false }));
        await flush();
        expect(getPostRun("d:c")).toMatchObject({
            status: "succeeded",
            progress: { index: 2, total: 9, label: "Write post" },
            result: { title: "T", slug: "t-1", published: true },
        });
    });

    it("reports a failed run with the end of its log", async () => {
        startPostRun("d:c", proposal, (async () => ({ ...ok, ok: false, published: false, logTail: "a\nb\nc\nd" })) as any);
        await flush();
        expect(getPostRun("d:c")).toMatchObject({ status: "failed", result: { error: "b\nc\nd", published: false } });
    });

    it("reports a pipeline that throws (e.g. other prompts waiting)", async () => {
        startPostRun("d:c", proposal, (async () => { throw new Error("Other prompts are already waiting"); }) as any);
        await flush();
        expect(getPostRun("d:c")).toMatchObject({ status: "failed", result: { error: "Other prompts are already waiting" } });
        expect(isPostRunning()).toBe(false);
    });

    it("refuses a second start while one is running", () => {
        startPostRun("d:c", proposal, (() => new Promise(() => {})) as any);
        expect(() => startPostRun("d:other", proposal, (async () => ok) as any)).toThrow("already being generated");
    });
});
