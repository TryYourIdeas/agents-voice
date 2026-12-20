import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, rmSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { savePiece, listPieces, deletePiece, recordLastGraded, readLastGraded } from "./practice-store.ts";

let dir: string;
beforeEach(() => (dir = mkdtempSync(path.join(os.tmpdir(), "stories-"))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const s = { title: "The Lost Key", source: "told" as const, score: "7", text: "Once.\n\n---\n\nTwice.", feedback: "## Story Score\n**Overall: 7/10**" };
const t1 = new Date("2026-12-20T10:00:00Z");
const t2 = new Date("2026-12-20T11:00:00Z");

describe("story store", () => {
    it("saves and reads back exactly", () => {
        savePiece("d", "1@c.us", "story", s, t1, dir);
        expect(listPieces("d", "1@c.us", "story", dir)[0]).toMatchObject({ ...s, savedAt: t1.toISOString(), file: "the-lost-key-2026-12-20.md" });
    });
    it("never overwrites a same-named story", () => {
        savePiece("d", "c", "story", s, t1, dir);
        expect(savePiece("d", "c", "story", { ...s, text: "Other." }, t2, dir).saved.file).toBe("the-lost-key-2026-12-20-2.md");
        expect(listPieces("d", "c", "story", dir).map((x) => x.text)).toEqual([s.text, "Other."]);
    });
    it("saves the same story once", () => {
        savePiece("d", "c", "story", s, t1, dir);
        const again = savePiece("d", "c", "story", { ...s, title: "New name" }, t2, dir);
        expect(again).toMatchObject({ alreadySaved: true, saved: { title: "The Lost Key" } });
        expect(listPieces("d", "c", "story", dir)).toHaveLength(1);
    });
    it("keeps chats apart", () => {
        const { saved } = savePiece("d", "1@c.us", "story", s, t1, dir);
        expect(listPieces("d", "2@g.us", "story", dir)).toEqual([]);
        deletePiece("d", "2@g.us", "story", saved.file, dir);
        expect(listPieces("d", "1@c.us", "story", dir)).toHaveLength(1);
        deletePiece("d", "1@c.us", "story", saved.file, dir);
        expect(listPieces("d", "1@c.us", "story", dir)).toEqual([]);
    });
    it("cannot leave the stories directory", () => {
        savePiece("d", "../../x", "story", s, t1, dir);
        expect(readdirSync(path.join(dir, "d", "stories"))).toHaveLength(1);
        expect(readdirSync(dir)).toEqual(["d"]);
    });
    it.each(['He said: "no"', 'It\'s "mine"', '"Quoted"', "La niña 🌙", "鍵の話", "!!!", "two\nlines"])("handles the name %s", (title) => {
        const { saved } = savePiece("d", "c", "story", { ...s, title }, t1, dir);
        expect(saved.file).toMatch(/^[^/\\]+\.md$/);
        expect(listPieces("d", "c", "story", dir)[0].title).toBe(title.replace("\n", " "));
    });
    it("treats a missing or corrupt last graded story as none", () => {
        expect(readLastGraded("d", "c", "story", dir)).toBeUndefined();
        recordLastGraded("d", "c", "story", { ...s, gradedAt: t1.toISOString() }, dir);
        expect(readLastGraded("d", "c", "story", dir)?.text).toBe(s.text);
        writeFileSync(path.join(dir, "d/stories/c/last-graded.json"), "{");
        expect(readLastGraded("d", "c", "story", dir)).toBeUndefined();
    });
    it("skips a file it cannot read", () => {
        savePiece("d", "c", "story", s, t1, dir);
        writeFileSync(path.join(dir, "d/stories/c/broken.md"), "no frontmatter");
        expect(listPieces("d", "c", "story", dir)).toHaveLength(1);
    });
});

describe("practice kinds", () => {
    it("keeps pitches and stories in separate folders", () => {
        savePiece("d", "c", "pitch", { ...s, title: "Elevator" }, t1, dir);
        expect(listPieces("d", "c", "story", dir)).toEqual([]);
        expect(listPieces("d", "c", "pitch", dir).map((x) => x.title)).toEqual(["Elevator"]);
        expect(readdirSync(path.join(dir, "d"))).toEqual(["pitches"]);
    });
    it("keeps the last graded pitch and the last graded story apart", () => {
        recordLastGraded("d", "c", "story", { ...s, gradedAt: t1.toISOString() }, dir);
        expect(readLastGraded("d", "c", "pitch", dir)).toBeUndefined();
        recordLastGraded("d", "c", "pitch", { ...s, text: "A pitch.", gradedAt: t1.toISOString() }, dir);
        expect(readLastGraded("d", "c", "story", dir)?.text).toBe(s.text);
        expect(readLastGraded("d", "c", "pitch", dir)?.text).toBe("A pitch.");
    });
    it("reads a last-graded file written before pitches existed", () => {
        mkdirSync(path.join(dir, "d/stories/c"), { recursive: true });
        writeFileSync(path.join(dir, "d/stories/c/last-graded.json"), JSON.stringify({ story: "Old.", score: "7", feedback: "f", source: "told", gradedAt: "x" }));
        expect(readLastGraded("d", "c", "story", dir)).toMatchObject({ text: "Old.", score: "7" });
    });
});
