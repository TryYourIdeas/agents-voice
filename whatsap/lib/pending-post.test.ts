import { describe, it, expect, beforeEach } from "vitest";
import { PENDING_POST_TTL_MS, getPendingPost, resetPendingPost, setPendingPost, takePendingPost } from "./pending-post.ts";

beforeEach(resetPendingPost);

describe("pending post", () => {
    it("holds one proposal per chat; a new one replaces it", () => {
        const a = setPendingPost("d:c", { name: "a", prompt: "A" });
        const b = setPendingPost("d:c", { name: "b", prompt: "B" });
        expect(getPendingPost("d:c")).toEqual(b);
        expect(a.id).not.toBe(b.id);
    });

    it("publishes by default but never an animation", () => {
        expect(setPendingPost("d:c", { name: "a", prompt: "A" }).publish).toBe(true);
        expect(setPendingPost("d:c", { name: "a", prompt: "A", publish: false }).publish).toBe(false);
        const animated = setPendingPost("d:c", { name: "a", prompt: "A", animated: true, publish: true });
        expect(animated).toMatchObject({ animated: true, publish: false });
    });

    it("expires after 15 minutes", () => {
        setPendingPost("d:c", { name: "a", prompt: "A" }, 1000);
        expect(getPendingPost("d:c", 1000 + PENDING_POST_TTL_MS)).toBeDefined();
        expect(getPendingPost("d:c", 1001 + PENDING_POST_TTL_MS)).toBeUndefined();
    });

    it("is taken only by its own id, and only once", () => {
        const p = setPendingPost("d:c", { name: "a", prompt: "A" });
        expect(takePendingPost("d:c", "forged")).toBeUndefined();
        expect(getPendingPost("d:c")).toBeDefined();
        expect(takePendingPost("d:c", p.id)).toEqual(p);
        expect(takePendingPost("d:c", p.id)).toBeUndefined();
    });
});
