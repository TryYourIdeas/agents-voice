import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createKnowledgeBase } from "./knowledge.ts";

let dir: string;
beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "kb-"));
});
afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
});

const read = (file: string) => readFile(path.join(dir, file), "utf-8");

describe("knowledge base", () => {
    it("starts empty, even when the directory does not exist yet", async () => {
        const kb = createKnowledgeBase(path.join(dir, "new"));
        expect(await kb.entries()).toEqual([]);
        expect(await readFile(path.join(dir, "new", "index.md"), "utf-8")).toContain("# Index");
    });

    it("saves a text under the given name and lists it in index.md", async () => {
        const kb = createKnowledgeBase(dir);
        const file = await kb.add("# Contact\nana@example.com", "Contact Details", "Email and\nphone [home]");

        expect(file).toBe("contact-details.md");
        expect(await read(file)).toBe("# Contact\nana@example.com\n");
        expect(await read("index.md")).toContain("- [contact-details.md](contact-details.md) — Email and phone home\n");
        expect(await kb.entries()).toEqual([{ path: "contact-details.md", description: "Email and phone home" }]);
        expect(await kb.read(file)).toContain("ana@example.com");
    });

    it("never overwrites a file or the index", async () => {
        const kb = createKnowledgeBase(dir);
        const names = await Promise.all([
            kb.add("one", "notes", "a"),
            kb.add("two", "notes", "b"),
            kb.add("three", "../index.md", "c"),
        ]);

        expect(names).toEqual(["notes.md", "notes-2.md", "index-2.md"]);
        expect(await read("notes.md")).toBe("one\n");
        expect((await kb.entries()).map((e) => e.path)).toEqual(names);
    });

    it("falls back to a default name", async () => {
        expect(await createKnowledgeBase(dir).add("x", "¿¿??", "d")).toBe("note.md");
    });

    it("reads only files listed in the index", async () => {
        await writeFile(path.join(dir, "secret.md"), "secret");
        const kb = createKnowledgeBase(dir);
        await expect(kb.read("secret.md")).rejects.toThrow(/not in the index/i);
        await expect(kb.read("../../etc/passwd")).rejects.toThrow(/not in the index/i);
    });
});
