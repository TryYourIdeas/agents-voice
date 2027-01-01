import { beforeEach, describe, expect, it } from "vitest";
import { openJobStore, type JobStore } from "./job-store.ts";
import type { JobPosting } from "./job-posting.ts";

const recipe = { item: "li", title: "h3", link: "a", idParams: [] };
const watch = { url: "https://a.example/list", title: "A jobs", recipe };
const posting = (n: number): JobPosting => ({ identity: `https://a.example/j/${n}`, title: `Job ${n}`, url: `https://a.example/j/${n}` });
const a = posting(1);
const b = { ...posting(2), publishDate: "2026-12-28", salaryRange: "10k", jobType: "remote" as const };

let store: JobStore;
beforeEach(() => {
    store = openJobStore(":memory:");
});

describe("job store", () => {
    it("announces nothing from the baseline and each new job one time", () => {
        const { id } = store.save(watch);
        store.record(id, [a], { baseline: true, now: 1 });
        expect(store.pendingEmail(id)).toEqual([]);
        expect(store.pendingPosts(id, 20)).toEqual([]);

        expect(store.record(id, [a, b, b], { baseline: false, now: 2 })).toEqual([b]);
        expect(store.pendingEmail(id)).toEqual([b]);
        store.markEmailed(id, [b.identity], 3);
        expect(store.pendingEmail(id)).toEqual([]);
        expect(store.pendingPosts(id, 20)).toEqual([b]);
        store.markPosted(id, b.identity, 4);
        expect(store.pendingPosts(id, 20)).toEqual([]);
    });

    it("gives the oldest posts first, up to the limit", () => {
        const { id } = store.save(watch);
        store.record(id, [posting(3), posting(1), posting(2)], { baseline: false, now: 1 });
        expect(store.pendingPosts(id, 2).map((p) => p.title)).toEqual(["Job 3", "Job 1"]);
    });

    it("keeps the id and the postings of a page that is watched again", () => {
        const first = store.save(watch);
        store.record(first.id, [a], { baseline: true, now: 1 });
        const again = store.save({ ...watch, recipe: { ...recipe, item: "tr" } });
        expect(again.id).toBe(first.id);
        expect(again.recipe.item).toBe("tr");
        expect(store.list()).toHaveLength(1);
        expect(store.record(first.id, [a], { baseline: false, now: 2 })).toEqual([]);
    });

    it("removes a watch with its postings", () => {
        const { id } = store.save(watch);
        store.record(id, [a], { baseline: false, now: 1 });
        store.remove(id);
        expect(store.get(id)).toBeUndefined();
        expect(store.pendingEmail(id)).toEqual([]);
    });

    it("counts failed checks until a good one", () => {
        const { id } = store.save(watch);
        expect(store.failed(id, 5)).toBe(1);
        expect(store.failed(id, 6)).toBe(2);
        store.markWarned(id);
        expect(store.get(id)).toMatchObject({ failures: 2, warned: true, lastAttemptAt: 6 });
        store.succeeded(id, 7);
        expect(store.get(id)).toMatchObject({ failures: 0, warned: false, lastCheckedAt: 7 });
    });
});
