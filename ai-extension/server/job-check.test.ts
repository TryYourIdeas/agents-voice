import { beforeEach, describe, expect, it, vi } from "vitest";
import { createJobChecker, type Announcer } from "./job-check.ts";
import { openJobStore, type JobStore } from "./job-store.ts";

const recipe = { item: "li", title: "h3", link: "a", idParams: [] };
const li = (n: number) => `<li><h3>Job ${n}</h3><a href="/j/${n}">see</a></li>`;
const list = (...ns: number[]) => `<ul>${ns.map(li).join("")}</ul>`;
const url = (n: number) => `https://a.example/j/${n}`;

let store: JobStore;
let id: number;
const announcer = { email: vi.fn<Announcer["email"]>(), post: vi.fn<Announcer["post"]>() };
let checker: ReturnType<typeof createJobChecker>;
const run = async (html: string) => (await checker.check(id, { html })).done;
const posted = () => announcer.post.mock.calls.map(([job]) => job.url);

beforeEach(() => {
    announcer.email.mockReset().mockResolvedValue(undefined);
    announcer.post.mockReset().mockResolvedValue("posted");
    store = openJobStore(":memory:");
    id = store.save({ url: "https://a.example/list", title: "A jobs", recipe }).id;
    store.record(id, [{ identity: url(1), title: "Job 1", url: url(1) }], { baseline: true, now: 1 });
    checker = createJobChecker({ store, announcer, pause: async () => {} });
});

describe("job check", () => {
    it("announces only the new jobs", async () => {
        const result = await checker.check(id, { html: list(1, 2, 2) });
        await result.done;
        expect(result).toMatchObject({ found: 2, added: 1 });
        expect(announcer.email).toHaveBeenCalledWith({
            kind: "new-jobs",
            page: { title: "A jobs", url: "https://a.example/list" },
            jobs: [{ identity: url(2), title: "Job 2", url: url(2) }],
        });
        expect(posted()).toEqual([url(2)]);
    });

    it("keeps postings pending while the bot is down and sends them one time later", async () => {
        announcer.email.mockRejectedValueOnce(new Error("down"));
        announcer.post.mockRejectedValueOnce(new Error("down"));
        await run(list(1, 2));
        await run(list(1, 2));
        await run(list(1, 2));
        expect(announcer.email).toHaveBeenCalledTimes(2);
        expect(posted()).toEqual([url(2), url(2)]);
    });

    it("posts a maximum of 20 jobs in one check", async () => {
        const html = list(...Array.from({ length: 25 }, (_, i) => i + 2));
        await run(html);
        expect(announcer.post).toHaveBeenCalledTimes(20);
        await run(html);
        expect(announcer.post).toHaveBeenCalledTimes(25);
    });

    it("does not send an unconfirmed post again", async () => {
        announcer.post.mockResolvedValueOnce("unconfirmed");
        await run(list(1, 2));
        await run(list(1, 2));
        expect(announcer.post).toHaveBeenCalledTimes(1);
    });

    it("announces one time when two checks run together", async () => {
        const both = await Promise.all([checker.check(id, { html: list(1, 2) }), checker.check(id, { html: list(1, 2) })]);
        await Promise.all(both.map((r) => r.done));
        expect(announcer.email).toHaveBeenCalledTimes(1);
        expect(posted()).toEqual([url(2)]);
    });

    it("warns one time after three failed checks and records nothing", async () => {
        await run("<ul></ul>");
        await (await checker.check(id, { error: "The tab did not load." })).done;
        expect(announcer.email).not.toHaveBeenCalled();
        await run(`<ul><li><h3></h3></li></ul>`);
        await run("<ul></ul>");
        expect(announcer.email.mock.calls.map(([body]) => body.kind)).toEqual(["warning"]);
        expect(announcer.post).not.toHaveBeenCalled();
        expect(store.pendingEmail(id)).toEqual([]);
    });

    it("tries the warning again when it could not be sent", async () => {
        announcer.email.mockRejectedValueOnce(new Error("down"));
        for (let i = 0; i < 5; i++) await run("<ul></ul>");
        expect(announcer.email).toHaveBeenCalledTimes(2);
    });
});
