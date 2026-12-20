import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { handleStoryCommand } from "./story-commands.ts";
import { listStories, recordLastGraded, saveStory } from "./story-store.ts";
import { defaultTitle, type StoryCommand } from "./story-rules.ts";

let dir: string;
beforeEach(() => (dir = mkdtempSync(path.join(os.tmpdir(), "stories-"))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const now = new Date("2026-12-20T10:00:00Z");
const story = "When I was nine I lost the only key to our house and had to choose.";
const graded = { story, score: "7", feedback: "**Overall: 7/10** good hook", source: "told" as const, gradedAt: now.toISOString() };
const run = (cmd: StoryCommand) => handleStoryCommand(cmd, "d", "c", now, dir);
const seed = () => recordLastGraded("d", "c", graded, dir);
const add = (title: string, text = title, score?: string) =>
    saveStory("d", "c", { title, source: score ? "told" : "built", score, story: text, feedback: `about ${title}` }, now, dir);

describe("save", () => {
    it("says when there is nothing to save", () => {
        expect(run({ kind: "save" })).toBe("No graded story to save yet. Tell the story coach a story first.");
    });
    it("names the story as asked", () => {
        seed();
        expect(run({ kind: "save", name: "The Key" })).toBe('Saved "The Key" as story 1.');
        expect(listStories("d", "c", dir)[0]).toMatchObject({ title: "The Key", story, score: "7" });
    });
    it("else names it after its first six words", () => {
        seed();
        expect(run({ kind: "save" })).toBe(`Saved "${defaultTitle(story)}" as story 1.`);
    });
    it("answers Already saved the second time", () => {
        seed();
        run({ kind: "save", name: "The Key" });
        expect(run({ kind: "save" })).toBe('Already saved as story 1: "The Key".');
    });
});

describe("list, read, delete", () => {
    it("lists with number, name, score, date and origin", () => {
        expect(run({ kind: "list" })).toBe("No saved stories yet.");
        add("A", "one", "7");
        add("B", "two");
        expect(run({ kind: "list" })).toBe("1. A — 7/10, 2026-12-20 (told)\n2. B — not reviewed, 2026-12-20 (built)");
    });
    it("reads by name", () => {
        add("The Key", "Once upon a time.", "7");
        expect(run({ kind: "read", ref: "the key" })).toBe("*The Key*\n\nOnce upon a time.\n\nabout The Key");
    });
    it("deletes by number and names what went", () => {
        add("A");
        add("B");
        expect(run({ kind: "delete", ref: "1" })).toBe('Deleted story 1: "A". Later numbers move down by one.');
        expect(listStories("d", "c", dir).map((s) => s.title)).toEqual(["B"]);
    });
    it.each(["0", "9", "Key", "moon"])("deletes nothing for %s", (ref) => {
        add("The Key Falls");
        add("The Key Returns");
        run({ kind: "delete", ref });
        expect(listStories("d", "c", dir)).toHaveLength(2);
    });
    it("shows the choices for an ambiguous name", () => {
        add("The Key Falls");
        add("The Key Returns");
        const out = run({ kind: "read", ref: "key" });
        expect(out).toContain('Several stories match "key":');
        expect(out).toContain("2. The Key Returns");
        expect(out).toContain("Use the number.");
    });
    it("explains a missing name or number", () => {
        expect(run({ kind: "read", ref: "" })).toBe("Usage: @ai read the story <name or number>");
        expect(run({ kind: "delete", ref: "" })).toBe("Usage: @ai delete story <name or number>");
        expect(run({ kind: "read", ref: "moon" })).toBe('No saved story "moon". Use "@ai list stories".');
    });
});

describe("review fixes: ordinary requests", () => {
    it.each(["and tell me what you think", "and start over", "time ideas for my kid"])("leaves '%s' to the agent", (ref) => {
        expect(run({ kind: "read", ref })).toBeUndefined();
        expect(run({ kind: "delete", ref })).toBeUndefined();
    });
    it("still finds a saved story with such a name", () => {
        add("And Then There Were None", "text");
        expect(run({ kind: "read", ref: "and then there were none" })).toContain("*And Then There Were None*");
    });
    it("says why a graded story could not be captured", () => {
        recordLastGraded("d", "c", { ...graded, story: "" }, dir);
        expect(run({ kind: "save" })).toMatch(/could not capture/i);
        expect(listStories("d", "c", dir)).toEqual([]);
    });
});

describe("save this story", () => {
    it("saves the given text unreviewed, then lists and reads it", () => {
        expect(run({ kind: "keep", name: "The Key", story: "I lost it." })).toBe('Saved "The Key" as story 1.');
        expect(run({ kind: "list" })).toBe("1. The Key — not reviewed, 2026-12-20 (told)");
        expect(run({ kind: "read", ref: "1" })).toBe("*The Key*\n\nI lost it.");
    });
    it("names it after its first six words, once", () => {
        run({ kind: "keep", story });
        expect(run({ kind: "keep", story })).toBe(`Already saved as story 1: "${defaultTitle(story)}".`);
    });
    it("asks for the text when there is none", () => {
        expect(run({ kind: "keep", name: "The Key", story: "" })).toBe("Usage: @ai save this story as <name>: <story>");
        expect(run({ kind: "list" })).toBe("No saved stories yet.");
    });
});
