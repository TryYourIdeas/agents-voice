import { describe, expect, it } from "vitest";
import { isDue, type JobWatch } from "./job-watch.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

describe("isDue", () => {
    const watch = { failures: 0, lastCheckedAt: 0, lastAttemptAt: 0 } as JobWatch;

    it("is due after the interval", () => {
        expect(isDue(watch, DAY - 1, DAY)).toBe(false);
        expect(isDue(watch, DAY, DAY)).toBe(true);
        expect(isDue({ failures: 0 } as JobWatch, 0, DAY)).toBe(true);
    });

    it("is due one hour after a failed check", () => {
        const failed = { ...watch, failures: 1, lastAttemptAt: DAY };
        expect(isDue(failed, DAY + HOUR - 1, DAY)).toBe(false);
        expect(isDue(failed, DAY + HOUR, DAY)).toBe(true);
    });
});
