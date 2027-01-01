// The job watch and its due rule.
import type { ParsingRecipe } from "./job-posting.ts";

/** A job list page that the system checks each day. */
export interface JobWatch {
    id: number;
    url: string;
    title: string;
    recipe: ParsingRecipe;
    lastCheckedAt?: number;
    lastAttemptAt?: number;
    /** Failed checks in sequence. */
    failures: number;
    /** The warning e-mail about these failures was sent. */
    warned: boolean;
}

const RETRY_MS = 3_600_000;

export function isDue(watch: JobWatch, now: number, intervalMs: number): boolean {
    if (watch.failures > 0) return now - (watch.lastAttemptAt ?? 0) >= Math.min(RETRY_MS, intervalMs);
    return watch.lastCheckedAt === undefined || now - watch.lastCheckedAt >= intervalMs;
}
