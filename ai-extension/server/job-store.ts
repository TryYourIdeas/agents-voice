// Job watches and their job postings, in SQLite.
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { JobPosting } from "./job-posting.ts";
import type { JobWatch } from "./job-watch.ts";

const SCHEMA = `
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS watches (
    id INTEGER PRIMARY KEY, url TEXT NOT NULL UNIQUE, title TEXT NOT NULL, recipe TEXT NOT NULL,
    last_checked_at INTEGER, last_attempt_at INTEGER, failures INTEGER NOT NULL DEFAULT 0, warned INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS postings (
    watch_id INTEGER NOT NULL REFERENCES watches(id) ON DELETE CASCADE,
    identity TEXT NOT NULL, title TEXT NOT NULL, url TEXT NOT NULL,
    publish_date TEXT, salary_range TEXT, job_type TEXT,
    first_seen_at INTEGER NOT NULL, emailed_at INTEGER, posted_at INTEGER,
    PRIMARY KEY (watch_id, identity)
);`;

function toWatch(row: any): JobWatch {
    return {
        id: row.id,
        url: row.url,
        title: row.title,
        recipe: JSON.parse(row.recipe),
        lastCheckedAt: row.last_checked_at ?? undefined,
        lastAttemptAt: row.last_attempt_at ?? undefined,
        failures: row.failures,
        warned: row.warned === 1,
    };
}

function toPosting(row: any): JobPosting {
    return {
        identity: row.identity,
        title: row.title,
        url: row.url,
        ...(row.publish_date && { publishDate: row.publish_date }),
        ...(row.salary_range && { salaryRange: row.salary_range }),
        ...(row.job_type && { jobType: row.job_type }),
    };
}

export function openJobStore(file: string) {
    if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
    const db = new DatabaseSync(file);
    db.exec(SCHEMA);

    const get = (id: number) => {
        const row = db.prepare("SELECT * FROM watches WHERE id = ?").get(id);
        return row && toWatch(row);
    };
    const pending = (id: number, column: "emailed_at" | "posted_at", limit: number) =>
        db.prepare(`SELECT * FROM postings WHERE watch_id = ? AND ${column} IS NULL ORDER BY rowid LIMIT ?`).all(id, limit).map(toPosting);

    return {
        get,
        list: (): JobWatch[] => db.prepare("SELECT * FROM watches ORDER BY id").all().map(toWatch),

        /** A page that is watched already keeps its postings and gets the new recipe. */
        save({ url, title, recipe }: Pick<JobWatch, "url" | "title" | "recipe">): JobWatch {
            const row = db
                .prepare(
                    `INSERT INTO watches (url, title, recipe) VALUES (?, ?, ?)
                     ON CONFLICT(url) DO UPDATE SET title = excluded.title, recipe = excluded.recipe RETURNING *`
                )
                .get(url, title, JSON.stringify(recipe));
            return toWatch(row);
        },

        remove(id: number): void {
            db.prepare("DELETE FROM watches WHERE id = ?").run(id);
        },

        /** Returns the postings that were never recorded for this watch. A baseline needs no announcement. */
        record(id: number, postings: JobPosting[], { baseline, now }: { baseline: boolean; now: number }): JobPosting[] {
            const insert = db.prepare(
                `INSERT OR IGNORE INTO postings (watch_id, identity, title, url, publish_date, salary_range, job_type, first_seen_at, emailed_at, posted_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            );
            const sent = baseline ? now : null;
            return postings.filter(
                (p) =>
                    insert.run(id, p.identity, p.title, p.url, p.publishDate ?? null, p.salaryRange ?? null, p.jobType ?? null, now, sent, sent)
                        .changes > 0
            );
        },

        pendingEmail: (id: number) => pending(id, "emailed_at", -1),
        pendingPosts: (id: number, limit: number) => pending(id, "posted_at", limit),

        markEmailed(id: number, identities: string[], now: number): void {
            const mark = db.prepare("UPDATE postings SET emailed_at = ? WHERE watch_id = ? AND identity = ?");
            for (const identity of identities) mark.run(now, id, identity);
        },

        markPosted(id: number, identity: string, now: number): void {
            db.prepare("UPDATE postings SET posted_at = ? WHERE watch_id = ? AND identity = ?").run(now, id, identity);
        },

        succeeded(id: number, now: number): void {
            db.prepare("UPDATE watches SET last_checked_at = ?, last_attempt_at = ?, failures = 0, warned = 0 WHERE id = ?").run(now, now, id);
        },

        /** Returns the number of failed checks in sequence. */
        failed(id: number, now: number): number {
            db.prepare("UPDATE watches SET last_attempt_at = ?, failures = failures + 1 WHERE id = ?").run(now, id);
            return get(id)?.failures ?? 0;
        },

        markWarned(id: number): void {
            db.prepare("UPDATE watches SET warned = 1 WHERE id = ?").run(id);
        },
    };
}

export type JobStore = ReturnType<typeof openJobStore>;
