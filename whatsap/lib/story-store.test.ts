import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, rmSync, readdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { saveStory, listStories, deleteStory, recordLastGraded, readLastGraded } from "./story-store.ts";

let dir: string;
beforeEach(() => (dir = mkdtempSync(path.join(os.tmpdir(), "stories-"))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const s = { title: "The Lost Key", source: "told" as const, score: "7", story: "Once.\n\n---\n\nTwice.", feedback: "## Story Score\n**Overall: 7/10**" };
const t1 = new Date("2026-12-20T10:00:00Z");
const t2 = new Date("2026-12-20T11:00:00Z");

describe("story store", () => {
    it("saves and reads back exactly", () => {
        saveStory("d", "1@c.us", s, t1, dir);
        expect(listStories("d", "1@c.us", dir)[0]).toMatchObject({ ...s, savedAt: t1.toISOString(), file: "the-lost-key-2026-12-20.md" });
    });
    it("never overwrites a same-named story", () => {
        saveStory("d", "c", s, t1, dir);
        expect(saveStory("d", "c", { ...s, story: "Other." }, t2, dir).saved.file).toBe("the-lost-key-2026-12-20-2.md");
        expect(listStories("d", "c", dir).map((x) => x.story)).toEqual([s.story, "Other."]);
    });
    it("saves the same story once", () => {
        saveStory("d", "c", s, t1, dir);
        const again = saveStory("d", "c", { ...s, title: "New name" }, t2, dir);
        expect(again).toMatchObject({ alreadySaved: true, saved: { title: "The Lost Key" } });
        expect(listStories("d", "c", dir)).toHaveLength(1);
    });
    it("keeps chats apart", () => {
        const { saved } = saveStory("d", "1@c.us", s, t1, dir);
        expect(listStories("d", "2@g.us", dir)).toEqual([]);
        deleteStory("d", "2@g.us", saved.file, dir);
        expect(listStories("d", "1@c.us", dir)).toHaveLength(1);
        deleteStory("d", "1@c.us", saved.file, dir);
        expect(listStories("d", "1@c.us", dir)).toEqual([]);
    });
    it("cannot leave the stories directory", () => {
        saveStory("d", "../../x", s, t1, dir);
        expect(readdirSync(path.join(dir, "d", "stories"))).toHaveLength(1);
        expect(readdirSync(dir)).toEqual(["d"]);
    });
    it.each(['He said: "no"', 'It\'s "mine"', '"Quoted"', "La niña 🌙", "鍵の話", "!!!", "two\nlines"])("handles the name %s", (title) => {
        const { saved } = saveStory("d", "c", { ...s, title }, t1, dir);
        expect(saved.file).toMatch(/^[^/\\]+\.md$/);
        expect(listStories("d", "c", dir)[0].title).toBe(title.replace("\n", " "));
    });
    it("treats a missing or corrupt last graded story as none", () => {
        expect(readLastGraded("d", "c", dir)).toBeUndefined();
        recordLastGraded("d", "c", { ...s, gradedAt: t1.toISOString() }, dir);
        expect(readLastGraded("d", "c", dir)?.story).toBe(s.story);
        writeFileSync(path.join(dir, "d/stories/c/last-graded.json"), "{");
        expect(readLastGraded("d", "c", dir)).toBeUndefined();
    });
    it("skips a file it cannot read", () => {
        saveStory("d", "c", s, t1, dir);
        writeFileSync(path.join(dir, "d/stories/c/broken.md"), "no frontmatter");
        expect(listStories("d", "c", dir)).toHaveLength(1);
    });
});
