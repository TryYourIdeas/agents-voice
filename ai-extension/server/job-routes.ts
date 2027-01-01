// The routes of the job watches. The extension opens the pages; here they are read and remembered.
import express, { type Express } from "express";
import { z } from "zod";
import type { AskModel } from "./forms.ts";
import { createJobChecker, type Announcer } from "./job-check.ts";
import { learnRecipe, RecipeRefused } from "./job-learn.ts";
import type { JobStore } from "./job-store.ts";
import { isDue } from "./job-watch.ts";

const DAY_MS = 86_400_000;

const webUrl = z.url({ protocol: /^https?$/ });
const watchSchema = z.object({ url: webUrl, title: z.string(), html: z.string().min(1), baseUrl: webUrl.optional() });
const checkSchema = z.union([z.object({ html: z.string(), baseUrl: webUrl.optional() }), z.object({ error: z.string() })]);

export interface JobRoutesConfig {
    store: JobStore;
    announcer: Announcer;
    ask: AskModel;
    maxHtmlChars: number;
    /** What the user is told when the model call fails. */
    describeError: (error: unknown) => string;
}

export function mountJobRoutes(app: Express, { store, announcer, ask, maxHtmlChars, describeError }: JobRoutesConfig): void {
    const checker = createJobChecker({ store, announcer });
    const intervalMs = Number(process.env.JOBS_CHECK_INTERVAL_MS) || DAY_MS;

    app.get("/api/jobs/watches", (_req, res) => {
        const now = Date.now();
        res.json({
            watches: store.list().map((watch) => ({
                id: watch.id,
                url: watch.url,
                title: watch.title,
                itemSelector: watch.recipe.item,
                titleSelector: watch.recipe.title,
                linkSelector: watch.recipe.link,
                due: isDue(watch, now, intervalMs),
                failures: watch.failures,
            })),
        });
    });

    app.post("/api/jobs/watches", async (req, res) => {
        const parsed = watchSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ error: parsed.error.message });
            return;
        }
        const { url, title } = parsed.data;
        try {
            const { recipe, postings } = await learnRecipe(ask, parsed.data, maxHtmlChars);
            const watch = store.save({ url, title: title || url, recipe });
            store.record(watch.id, postings, { baseline: true, now: Date.now() });
            store.succeeded(watch.id, Date.now());
            const jobs = [...new Map(postings.map((posting) => [posting.identity, posting])).values()];
            res.json({ watch: { id: watch.id, url, title: watch.title }, jobs });
        } catch (error) {
            console.error(`[ai-extension] could not watch ${url}:`, error);
            if (error instanceof RecipeRefused) res.status(422).json({ error: error.message });
            else res.status(500).json({ error: describeError(error) });
        }
    });

    app.delete("/api/jobs/watches/:id", (req, res) => {
        store.remove(Number(req.params.id));
        res.status(204).end();
    });

    app.post("/api/jobs/watches/:id/check", async (req, res) => {
        const parsed = checkSchema.safeParse(req.body);
        const id = Number(req.params.id);
        if (!parsed.success) {
            res.status(400).json({ error: parsed.error.message });
            return;
        }
        if (!store.get(id)) {
            res.status(404).json({ error: "There is no such job watch." });
            return;
        }
        // Answered before the announcements end: Chrome stops a service worker whose fetch waits too long.
        try {
            const { found, added } = await checker.check(id, parsed.data);
            res.json({ found, added });
        } catch (error) {
            // Express 4 does not catch a rejection: it would stop the server, chat included.
            console.error(`[ai-extension] check of watch ${id} broke:`, error);
            res.status(500).json({ error: "Could not record the check" });
        }
    });
}
