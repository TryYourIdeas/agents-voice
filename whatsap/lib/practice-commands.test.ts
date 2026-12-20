import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { handlePracticeCommand } from "./practice-commands.ts";
import { listPieces, recordLastGraded, savePiece } from "./practice-store.ts";
import { defaultTitle, type PracticeCommand } from "./practice-rules.ts";

let dir: string;
beforeEach(() => (dir = mkdtempSync(path.join(os.tmpdir(), "stories-"))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const now = new Date("2026-12-20T10:00:00Z");
const story = "When I was nine I lost the only key to our house and had to choose.";
const graded = { text: story, score: "7", feedback: "**Overall: 7/10** good hook", source: "told" as const, gradedAt: now.toISOString() };
type Story = PracticeCommand extends infer C ? (C extends unknown ? Omit<C, "practiceKind"> : never) : never;
const run = (cmd: Story) => handlePracticeCommand({ practiceKind: "story", ...cmd } as PracticeCommand, "d", "c", now, dir);
const seed = () => recordLastGraded("d", "c", "story", graded, dir);
const add = (title: string, text = title, score?: string) =>
    savePiece("d", "c", "story", { title, source: score ? "told" : "built", score, text: text, feedback: `about ${title}` }, now, dir);

describe("save", () => {
    it("says when there is nothing to save", () => {
        expect(run({ kind: "save" })).toBe("No graded story to save yet. Tell the story coach a story first.");
    });
    it("names the story as asked", () => {
        seed();
        expect(run({ kind: "save", name: "The Key" })).toBe('Saved "The Key" as story 1.');
        expect(listPieces("d", "c", "story", dir)[0]).toMatchObject({ title: "The Key", text: story, score: "7" });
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
        expect(listPieces("d", "c", "story", dir).map((s) => s.title)).toEqual(["B"]);
    });
    it.each(["0", "9", "Key", "moon"])("deletes nothing for %s", (ref) => {
        add("The Key Falls");
        add("The Key Returns");
        run({ kind: "delete", ref });
        expect(listPieces("d", "c", "story", dir)).toHaveLength(2);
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
        recordLastGraded("d", "c", "story", { ...graded, text: "" }, dir);
        expect(run({ kind: "save" })).toMatch(/could not capture/i);
        expect(listPieces("d", "c", "story", dir)).toEqual([]);
    });
});

describe("save this story", () => {
    it("saves the given text unreviewed, then lists and reads it", () => {
        expect(run({ kind: "keep", name: "The Key", text: "I lost it." })).toBe('Saved "The Key" as story 1.');
        expect(run({ kind: "list" })).toBe("1. The Key — not reviewed, 2026-12-20 (told)");
        expect(run({ kind: "read", ref: "1" })).toBe("*The Key*\n\nI lost it.");
    });
    it("names it after its first six words, once", () => {
        run({ kind: "keep", text: story });
        expect(run({ kind: "keep", text: story })).toBe(`Already saved as story 1: "${defaultTitle(story)}".`);
    });
    it("asks for the text when there is none", () => {
        expect(run({ kind: "keep", name: "The Key", text: "" })).toBe("Usage: @ai save this story as <name>: <story>");
        expect(run({ kind: "list" })).toBe("No saved stories yet.");
    });
});

describe("pitches", () => {
    const pitch = "I help freelancers send an invoice in ten minutes instead of two hours every single week of the year.";
    const pgraded = { text: pitch, score: "8", feedback: "**Overall: 8/10**", source: "told" as const, gradedAt: now.toISOString() };
    const runP = (cmd: Record<string, unknown>) => handlePracticeCommand({ practiceKind: "pitch", ...cmd } as PracticeCommand, "d", "c", now, dir);
    const addP = (title: string, text = title, score?: string) =>
        savePiece("d", "c", "pitch", { title, source: score ? "told" : "built", score, text, feedback: `about ${title}` }, now, dir);

    it("says when there is nothing to save", () => {
        expect(runP({ kind: "save" })).toBe("No graded pitch to save yet. Tell the pitch coach a pitch first.");
    });
    it("saves the last graded pitch under a name, then says Already saved", () => {
        recordLastGraded("d", "c", "pitch", pgraded, dir);
        expect(runP({ kind: "save", name: "Elevator" })).toBe('Saved "Elevator" as pitch 1.');
        expect(runP({ kind: "save" })).toBe('Already saved as pitch 1: "Elevator".');
        expect(listPieces("d", "c", "pitch", dir)[0]).toMatchObject({ title: "Elevator", text: pitch, score: "8" });
    });
    it("says why a graded pitch could not be captured", () => {
        recordLastGraded("d", "c", "pitch", { ...pgraded, text: "" }, dir);
        expect(runP({ kind: "save" })).toBe(
            "I could not capture the pitch the coach just graded. Send it to the coach in one message (at least 20 words), then save."
        );
    });
    it("lists, reads and deletes", () => {
        expect(runP({ kind: "list" })).toBe("No saved pitches yet.");
        addP("A", "one", "8");
        addP("B", "two");
        expect(runP({ kind: "list" })).toBe("1. A — 8/10, 2026-12-20 (told)\n2. B — not reviewed, 2026-12-20 (built)");
        expect(runP({ kind: "read", ref: "b" })).toBe("*B*\n\ntwo\n\nabout B");
        expect(runP({ kind: "delete", ref: "1" })).toBe('Deleted pitch 1: "A". Later numbers move down by one.');
    });
    it("words the misses for pitches", () => {
        addP("The Key Falls");
        addP("The Key Returns");
        expect(runP({ kind: "read", ref: "9" })).toBe('No saved pitch "9". Use "@ai list pitches".');
        expect(runP({ kind: "read", ref: "key" })).toMatch(/^Several pitches match "key":/);
        expect(runP({ kind: "read", ref: "" })).toBe("Usage: @ai read the pitch <name or number>");
        expect(runP({ kind: "delete", ref: "" })).toBe("Usage: @ai delete pitch <name or number>");
        expect(runP({ kind: "read", ref: "and tell me what you think" })).toBeUndefined();
    });
    it("keeps the user's own pitch unreviewed", () => {
        expect(runP({ kind: "keep", name: "Demo", text: pitch })).toBe('Saved "Demo" as pitch 1.');
        expect(runP({ kind: "keep", name: "Demo", text: "" })).toBe("Usage: @ai save this pitch as <name>: <pitch>");
    });
    it("never mixes pitches with stories", () => {
        add("A story", "Once.", "7");
        addP("A pitch", "Hello.", "8");
        expect(run({ kind: "list" })).toBe("1. A story — 7/10, 2026-12-20 (told)");
        expect(runP({ kind: "list" })).toBe("1. A pitch — 8/10, 2026-12-20 (told)");
        seed();
        expect(runP({ kind: "save" })).toBe("No graded pitch to save yet. Tell the pitch coach a pitch first.");
    });
});

describe("requests that only look like read/delete commands", () => {
    it.each(["deck", "deck notes", "deck from the folder", "about my dog"])("leaves 'the pitch %s' and 'the story %s' to the agent", (ref) => {
        expect(handlePracticeCommand({ practiceKind: "pitch", kind: "read", ref }, "d", "c", now, dir)).toBeUndefined();
        expect(handlePracticeCommand({ practiceKind: "story", kind: "delete", ref }, "d", "c", now, dir)).toBeUndefined();
    });
    it("still finds a saved pitch called Deck", () => {
        savePiece("d", "c", "pitch", { title: "Deck", source: "told", text: "x", feedback: "" }, now, dir);
        expect(handlePracticeCommand({ practiceKind: "pitch", kind: "read", ref: "deck" }, "d", "c", now, dir)).toContain("*Deck*");
    });
});
