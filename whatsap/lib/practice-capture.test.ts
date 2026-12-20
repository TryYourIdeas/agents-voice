import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { recordCoachReply } from "./practice-capture.ts";
import { readLastGraded } from "./practice-store.ts";

let dir: string;
beforeEach(() => (dir = mkdtempSync(path.join(os.tmpdir(), "stories-"))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const story = Array(30).fill("word").join(" ");
const grade = "## Story Score\n**Overall: 7/10**\n\n| Hook | 6/10 |";
const now = new Date("2026-12-20T10:00:00Z");

describe("recordCoachReply", () => {
    it("records story, score and feedback on a grade", () => {
        recordCoachReply("story", "d", "c", story, grade, { now, baseDir: dir });
        expect(readLastGraded("d", "c", "story", dir)).toEqual({ text: story, score: "7", feedback: grade, source: "told", gradedAt: now.toISOString() });
    });
    it.each(["scheduled:daily-story:1", "c:story-review"])("records nothing for thread %s", (thread) => {
        recordCoachReply("story", "d", thread, story, grade, { baseDir: dir });
        expect(readLastGraded("d", thread, "story", dir)).toBeUndefined();
    });
    it("keeps the earlier story when the reply is not a grade", () => {
        recordCoachReply("story", "d", "c", story, grade, { baseDir: dir });
        recordCoachReply("story", "d", "c", Array(40).fill("why").join(" "), "Because the hook was slow.", { baseDir: dir });
        expect(readLastGraded("d", "c", "story", dir)?.text).toBe(story);
    });
    it("does not throw when the store fails", () => {
        const file = path.join(dir, "not-a-directory");
        writeFileSync(file, "x");
        const log = vi.spyOn(console, "error").mockImplementation(() => {});
        expect(() => recordCoachReply("story", "d", "c", story, grade, { baseDir: file })).not.toThrow();
        expect(log).toHaveBeenCalled();
        log.mockRestore();
    });
});

describe("recordCoachReply on a delegated turn", () => {
    it("takes the story from what the user wrote, never from the delegating model's task", () => {
        const task = Array(40).fill("reworded").join(" ");
        recordCoachReply("story", "d", "c", task, grade, { userMessage: "grade it", baseDir: dir });
        expect(readLastGraded("d", "c", "story", dir)?.text).toBe("");
        recordCoachReply("story", "d", "c", task, grade, { userMessage: story, baseDir: dir });
        expect(readLastGraded("d", "c", "story", dir)?.text).toBe(story);
    });
});

describe("review fixes: stale or wrong last graded story", () => {
    const newGrade = "## Story Score\n**Overall: 5/10**\n\n| Hook | 3/10 |";
    it("does not leave an older story behind when a new grade has no usable story", () => {
        recordCoachReply("story", "d", "c", story, grade, { baseDir: dir });
        recordCoachReply("story", "d", "c", "grade it", newGrade, { baseDir: dir });
        expect(readLastGraded("d", "c", "story", dir)?.text).toBe("");
    });
    it("keeps the story when the coach repeats the same score table", () => {
        recordCoachReply("story", "d", "c", story, grade, { baseDir: dir });
        for (const question of ["why?", Array(40).fill("why").join(" ")]) {
            recordCoachReply("story", "d", "c", question, `Sure, here it is again.\n${grade}`, { baseDir: dir });
            expect(readLastGraded("d", "c", "story", dir)?.text).toBe(story);
        }
    });
});
