import { describe, it, expect, beforeEach } from "vitest";
import { postProposeTool } from "./post-propose.tool.ts";
import { getPendingPost, resetPendingPost } from "../lib/pending-post.ts";

beforeEach(resetPendingPost);
const call = (args: object, thread_id: string | null = "device:primary:agent:post-writer:browser-s1") =>
    postProposeTool.invoke(args as any, { configurable: { thread_id: thread_id ?? undefined } } as any) as Promise<string>;

describe("post_propose", () => {
    it("records a proposal for the panel session and says nothing ran", async () => {
        const out = await call({ name: "Index MD Hub!", prompt: " Write about X ", animated: true });
        expect(out).toContain("NOTHING HAS RUN");
        expect(getPendingPost("primary:browser-s1")).toMatchObject({ name: "index-md-hub", prompt: "Write about X", animated: true, publish: false });
    });

    it("refuses without a conversation, a name or a prompt", async () => {
        expect(await call({ name: "a", prompt: "p" }, null)).toContain("Error");
        expect(await call({ name: "!!!", prompt: "p" })).toContain("Error");
        expect(await call({ name: "a", prompt: "  " })).toContain("Error");
        expect(getPendingPost("primary:browser-s1")).toBeUndefined();
    });
});
