// One check of a watched page, and the announcement of what is new.
import type { JobPosting } from "./job-posting.ts";
import { parseJobPostings, recipeProblem } from "./job-recipe.ts";
import type { JobStore } from "./job-store.ts";
import type { JobWatch } from "./job-watch.ts";

type WatchedPage = Pick<JobWatch, "title" | "url">;
export type EmailAnnouncement =
    | { kind: "new-jobs"; page: WatchedPage; jobs: JobPosting[] }
    | { kind: "warning"; page: WatchedPage; reason: string };

/** Sends the announcements (the bot does). A rejection means that nothing was sent. */
export interface Announcer {
    email(announcement: EmailAnnouncement): Promise<void>;
    post(job: JobPosting): Promise<"posted" | "unconfirmed">;
}

const MAX_POSTS_PER_CHECK = 20;
const WARN_AFTER_FAILURES = 3;
const POST_PAUSE_MS = 3000;

export function createJobChecker({
    store,
    announcer,
    now = Date.now,
    pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
}: {
    store: JobStore;
    announcer: Announcer;
    now?: () => number;
    pause?: (ms: number) => Promise<void>;
}) {
    // One announcement at a time for each watch: two checks must not send one job two times.
    const queues = new Map<number, Promise<void>>();
    function enqueue(id: number, work: () => Promise<void>): Promise<void> {
        const next = (queues.get(id) ?? Promise.resolve())
            .then(work)
            .catch((error) => console.error(`[ai-extension] announcement for watch ${id} failed:`, error));
        queues.set(id, next);
        return next;
    }

    async function announce({ id, title, url }: JobWatch): Promise<void> {
        const jobs = store.pendingEmail(id);
        if (jobs.length) {
            try {
                await announcer.email({ kind: "new-jobs", page: { title, url }, jobs });
                store.markEmailed(id, jobs.map((job) => job.identity), now());
            } catch (error) {
                console.error(`[ai-extension] e-mail about ${url} not sent:`, error);
            }
        }
        for (const [index, job] of store.pendingPosts(id, MAX_POSTS_PER_CHECK).entries()) {
            if (index) await pause(POST_PAUSE_MS);
            if (!store.get(id)) return; // the user stopped the watch
            // An unconfirmed message can still arrive, so it is not sent again. A rejection stops the run.
            await announcer.post(job);
            store.markPosted(id, job.identity, now());
        }
    }

    async function warn(id: number, reason: string): Promise<void> {
        const watch = store.get(id);
        if (!watch || watch.warned || watch.failures < WARN_AFTER_FAILURES) return;
        await announcer.email({ kind: "warning", page: { title: watch.title, url: watch.url }, reason });
        store.markWarned(id);
    }

    return {
        /** The result is recorded when this resolves; `done` ends when the announcements end. */
        async check(id: number, result: { html: string; baseUrl?: string } | { error: string }) {
            const watch = store.get(id);
            if (!watch) throw new Error(`There is no job watch ${id}`);
            const postings = "html" in result ? parseJobPostings(result.html, watch.recipe, result.baseUrl ?? watch.url) : [];
            // Two jobs with one identity would hide every later job, so such a page fails the check too.
            const problem = recipeProblem(postings);
            if (problem) {
                store.failed(id, now());
                const reason = "error" in result ? result.error : problem;
                console.warn(`[ai-extension] check of ${watch.url} failed: ${reason}`);
                return { found: 0, added: 0, done: enqueue(id, () => warn(id, reason)) };
            }
            const added = store.record(id, postings, { baseline: false, now: now() });
            store.succeeded(id, now());
            const found = new Set(postings.map((posting) => posting.identity)).size;
            console.log(`[ai-extension] check of ${watch.url}: ${found} jobs, ${added.length} new`);
            return { found, added: added.length, done: enqueue(id, () => announce(watch)) };
        },
    };
}
