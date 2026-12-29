import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createApp } from "./http.ts";
import { openJobStore, type JobStore } from "./job-store.ts";
import type { Announcer } from "./job-check.ts";

const ORIGIN = "chrome-extension://test-extension-id";
const recipe = JSON.stringify({ item: "li", title: "h3", link: "a", idParams: [] });
const li = (n: number) => `<li><h3>Job ${n}</h3><a href="/j/${n}">see</a></li>`;
const html = (...ns: number[]) => `<ul>${ns.map(li).join("")}</ul>`;
const page = { url: "https://a.example/list", title: "A jobs", html: html(1) };

let store: JobStore;
let reply: string;
const announcer = { email: vi.fn<Announcer["email"]>(), post: vi.fn<Announcer["post"]>() };
const app = () =>
    createApp({ extensionId: "test-extension-id", maxContextChars: 1000, jobs: { store, announcer }, ask: async () => reply });

beforeEach(() => {
    store = openJobStore(":memory:");
    reply = recipe;
    announcer.email.mockReset().mockResolvedValue(undefined);
    announcer.post.mockReset().mockResolvedValue("posted");
});

describe("job routes", () => {
    it("watches a page and takes its jobs as the baseline", async () => {
        const server = app();
        const made = await request(server).post("/api/jobs/watches").set("Origin", ORIGIN).send(page);
        expect(made.status).toBe(200);
        expect(made.body).toMatchObject({ watch: { url: page.url, title: "A jobs" }, jobs: [{ title: "Job 1" }] });

        const listed = await request(server).get("/api/jobs/watches");
        expect(listed.body.watches).toEqual([
            { id: made.body.watch.id, url: page.url, title: "A jobs", itemSelector: "li", titleSelector: "h3", linkSelector: "a", due: false, failures: 0 },
        ]);
        expect(announcer.email).not.toHaveBeenCalled();
    });

    it("announces nothing when the same page is watched again", async () => {
        const server = app();
        await request(server).post("/api/jobs/watches").send(page);
        const again = await request(server).post("/api/jobs/watches").send({ ...page, html: html(1, 2) });
        await request(server).post(`/api/jobs/watches/${again.body.watch.id}/check`).send({ html: html(1, 2) });
        expect(store.list()).toHaveLength(1);
        expect(announcer.post).not.toHaveBeenCalled();
    });

    it("answers a check before the announcements end", async () => {
        const server = app();
        const { body } = await request(server).post("/api/jobs/watches").send(page);
        announcer.post.mockReturnValue(new Promise(() => {}));
        const checked = await request(server).post(`/api/jobs/watches/${body.watch.id}/check`).send({ html: html(1, 2) });
        expect(checked.body).toEqual({ found: 2, added: 1 });
    });

    it("gives the reason when no recipe works", async () => {
        reply = JSON.stringify({ item: ".none", title: "h3", link: "a" });
        const res = await request(app()).post("/api/jobs/watches").send(page);
        expect(res.status).toBe(422);
        expect(res.body.error).toMatch(/found no job/);
        expect(store.list()).toEqual([]);
    });

    it("stops a watch", async () => {
        const server = app();
        const { body } = await request(server).post("/api/jobs/watches").send(page);
        expect((await request(server).delete(`/api/jobs/watches/${body.watch.id}`)).status).toBe(204);
        expect(store.list()).toEqual([]);
        expect((await request(server).post(`/api/jobs/watches/${body.watch.id}/check`).send({ html: "" })).status).toBe(404);
    });

    it("refuses other origins and bad requests", async () => {
        const server = app();
        expect((await request(server).post("/api/jobs/watches").set("Origin", "https://evil.example").send(page)).status).toBe(403);
        expect((await request(server).post("/api/jobs/watches").send({ ...page, url: "file:///etc/passwd" })).status).toBe(400);
    });

    it("resolves links against the base address at the first reading too", async () => {
        const res = await request(app())
            .post("/api/jobs/watches")
            .send({ ...page, html: `<li><h3>Dev</h3><a href="7">see</a></li>`, baseUrl: "https://a.example/careers/" });
        expect(res.body.jobs[0].url).toBe("https://a.example/careers/7");
    });

    it("answers 500, and does not stop the server, when a check breaks", async () => {
        const server = app();
        const { body } = await request(server).post("/api/jobs/watches").send(page);
        store.record = () => {
            throw new Error("disk full");
        };
        const res = await request(server).post(`/api/jobs/watches/${body.watch.id}/check`).send({ html: html(2) });
        expect(res.status).toBe(500);
    });

    it("says that the model server does not answer", async () => {
        const down = createApp({
            extensionId: "test-extension-id",
            maxContextChars: 1000,
            jobs: { store, announcer },
            ask: async () => {
                throw Object.assign(new Error("Connection error."), { name: "Error", cause: { code: "ECONNREFUSED" } });
            },
        });
        const res = await request(down).post("/api/jobs/watches").send(page);
        expect(res.body.error).toBe("The model server does not answer. Make sure that it runs.");
    });
});
