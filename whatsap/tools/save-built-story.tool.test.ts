import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createSaveBuiltStoryTool } from "./save-built-story.tool.ts";
import { listStories, readLastGraded } from "../lib/story-store.ts";
import { handleStoryCommand } from "../lib/story-commands.ts";

let dir: string;
beforeEach(() => (dir = mkdtempSync(path.join(os.tmpdir(), "stories-"))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const args = { title: "The Lighthouse", theme: "a keeper stops trusting the sea", story: "Once there was a keeper.", review: "Stronger ending.", score: "8" };
const save = (configurable: Record<string, unknown>, input: Record<string, unknown> = args) =>
    createSaveBuiltStoryTool(dir).invoke(input as any, { configurable });

describe("save_built_story", () => {
    it("saves under the builder's chat and marks it the last graded story", async () => {
        const out = await save({ thread_id: "device:d:agent:story-builder:1@c.us" });
        expect(out).toBe('Saved "The Lighthouse" as story 1 in this chat\'s saved stories.');
        const [saved] = listStories("d", "1@c.us", dir);
        expect(saved).toMatchObject({ title: "The Lighthouse", source: "built", score: "8", feedback: "Stronger ending." });
        expect(saved.story).toBe("_a keeper stops trusting the sea_\n\nOnce there was a keeper.");
        expect(readLastGraded("d", "1@c.us", dir)?.title).toBe("The Lighthouse");
        expect(handleStoryCommand({ kind: "save" }, "d", "1@c.us", new Date(), dir)).toBe('Already saved as story 1: "The Lighthouse".');
    });
    it("files a scheduled run under the destination chat", async () => {
        await save({ thread_id: "device:d:agent:story-builder:scheduled:t:1", destination_chat: "9@g.us" });
        expect(listStories("d", "9@g.us", dir)).toHaveLength(1);
    });
    it("saves an unreviewed draft without making it graded", async () => {
        const { score, ...unreviewed } = args;
        await save({ thread_id: "device:d:c" }, unreviewed);
        expect(listStories("d", "c", dir)[0].score).toBeUndefined();
        expect(readLastGraded("d", "c", dir)).toBeUndefined();
    });
    it.each([["8/10", "8"], ["7.5 out of 10", "7.5"]])("keeps only the number of the score %s", async (score, expected) => {
        await save({ thread_id: "device:d:c" }, { ...args, score });
        expect(listStories("d", "c", dir)[0].score).toBe(expected);
    });
});
