import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createSaveBuiltPieceTool, saveBuiltPitchTool } from "./save-built-piece.tool.ts";
import { listPieces, readLastGraded } from "../lib/practice-store.ts";
import { handlePracticeCommand } from "../lib/practice-commands.ts";

let dir: string;
beforeEach(() => (dir = mkdtempSync(path.join(os.tmpdir(), "stories-"))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const args = { title: "The Lighthouse", theme: "a keeper stops trusting the sea", story: "Once there was a keeper.", review: "Stronger ending.", score: "8" };
const save = (configurable: Record<string, unknown>, input: Record<string, unknown> = args) =>
    createSaveBuiltPieceTool("story", dir).invoke(input as any, { configurable });

describe("save_built_story", () => {
    it("saves under the builder's chat and marks it the last graded story", async () => {
        const out = await save({ thread_id: "device:d:agent:story-builder:1@c.us" });
        expect(out).toBe('Saved "The Lighthouse" as story 1 in this chat\'s saved stories.');
        const [saved] = listPieces("d", "1@c.us", "story", dir);
        expect(saved).toMatchObject({ title: "The Lighthouse", source: "built", score: "8", feedback: "Stronger ending." });
        expect(saved.text).toBe("_a keeper stops trusting the sea_\n\nOnce there was a keeper.");
        expect(readLastGraded("d", "1@c.us", "story", dir)?.title).toBe("The Lighthouse");
        expect(handlePracticeCommand({ practiceKind: "story", kind: "save" }, "d", "1@c.us", new Date(), dir)).toBe('Already saved as story 1: "The Lighthouse".');
    });
    it("files a scheduled run under the destination chat", async () => {
        await save({ thread_id: "device:d:agent:story-builder:scheduled:t:1", destination_chat: "9@g.us" });
        expect(listPieces("d", "9@g.us", "story", dir)).toHaveLength(1);
    });
    it("saves an unreviewed draft without making it graded", async () => {
        const { score, ...unreviewed } = args;
        await save({ thread_id: "device:d:c" }, unreviewed);
        expect(listPieces("d", "c", "story", dir)[0].score).toBeUndefined();
        expect(readLastGraded("d", "c", "story", dir)).toBeUndefined();
    });
    it.each([["8/10", "8"], ["7.5 out of 10", "7.5"]])("keeps only the number of the score %s", async (score, expected) => {
        await save({ thread_id: "device:d:c" }, { ...args, score });
        expect(listPieces("d", "c", "story", dir)[0].score).toBe(expected);
    });
});

describe("save_built_pitch", () => {
    const pitchArgs = { title: "Freelancer invoices", theme: "30-second networking pitch · freelancers · book a call", pitch: "I help freelancers invoice in ten minutes.", review: "Sharper hook.", score: "8/10" };
    const savePitch = (configurable: Record<string, unknown>, input: Record<string, unknown> = pitchArgs) =>
        createSaveBuiltPieceTool("pitch", dir).invoke(input as any, { configurable });

    it("is the named-only tool for pitches", () => {
        expect(saveBuiltPitchTool.name).toBe("save_built_pitch");
    });
    it("saves under the builder's chat in pitches/, marks it the last graded pitch and leaves stories alone", async () => {
        const out = await savePitch({ thread_id: "device:d:agent:pitch-builder:1@c.us" });
        expect(out).toBe('Saved "Freelancer invoices" as pitch 1 in this chat\'s saved pitches.');
        const [saved] = listPieces("d", "1@c.us", "pitch", dir);
        expect(saved).toMatchObject({ source: "built", score: "8", feedback: "Sharper hook." });
        expect(saved.text).toBe("_30-second networking pitch · freelancers · book a call_\n\nI help freelancers invoice in ten minutes.");
        expect(readLastGraded("d", "1@c.us", "pitch", dir)?.title).toBe("Freelancer invoices");
        expect(listPieces("d", "1@c.us", "story", dir)).toEqual([]);
        expect(readLastGraded("d", "1@c.us", "story", dir)).toBeUndefined();
        expect(handlePracticeCommand({ practiceKind: "pitch", kind: "save" }, "d", "1@c.us", new Date(), dir)).toBe('Already saved as pitch 1: "Freelancer invoices".');
    });
    it("files a scheduled run under the destination chat", async () => {
        await savePitch({ thread_id: "device:d:agent:pitch-builder:scheduled:t:1", destination_chat: "9@g.us" });
        expect(listPieces("d", "9@g.us", "pitch", dir)).toHaveLength(1);
    });
});
