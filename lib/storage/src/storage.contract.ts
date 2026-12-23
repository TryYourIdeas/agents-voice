// The behaviour every mount must have. local.test.ts and s3.test.ts run it.
import { describe, expect, it } from "vitest";
import { AlreadyExists, NotFound, OutsideScope, PathConflict, VersionMismatch } from "./errors.ts";
import type { Storage } from "./types.ts";

const text = (bytes: Uint8Array) => Buffer.from(bytes).toString("utf-8");

export function contract(label: string, make: () => Promise<Storage>, mount: "/local" | "/s3"): void {
    describe(label, () => {
        const p = (rest: string) => `${mount}/${rest}`;

        it("saves and loads text and bytes", async () => {
            const storage = await make();
            await storage.save(p("a/b.txt"), "hi");
            await storage.save(p("a/c.bin"), new Uint8Array([0, 255, 10]));
            expect(text(await storage.load(p("a/b.txt")))).toBe("hi");
            expect([...(await storage.load(p("a/c.bin")))]).toEqual([0, 255, 10]);
        });

        it("keeps spaces and non-ASCII names", async () => {
            const storage = await make();
            await storage.save(p("relatório final.md"), "ação");
            expect(text(await storage.load(p("relatório final.md")))).toBe("ação");
            expect(await storage.ls(mount)).toEqual([{ name: "relatório final.md", type: "file" }]);
        });

        it("loads a byte range", async () => {
            const storage = await make();
            await storage.save(p("n.txt"), "0123456789");
            expect(text(await storage.load(p("n.txt"), { offset: 3, length: 4 }))).toBe("3456");
            expect(text(await storage.load(p("n.txt"), { offset: 7 }))).toBe("789");
            expect(text(await storage.load(p("n.txt"), { offset: 50 }))).toBe("");
            expect(text(await storage.load(p("n.txt"), { length: 0 }))).toBe("");
        });

        it("lists one level, sorted", async () => {
            const storage = await make();
            await storage.save(p("d/sub/b.txt"), "b");
            await storage.save(p("d/a.txt"), "a");
            expect(await storage.ls(p("d"))).toEqual([{ name: "a.txt", type: "file" }, { name: "sub", type: "directory" }]);
        });

        it("lists a missing directory as empty", async () => {
            expect(await (await make()).ls(p("nope"))).toEqual([]);
        });

        it("stats a file, a directory and a missing path", async () => {
            const storage = await make();
            await storage.save(p("d/a.txt"), "hi");
            expect(await storage.stat(p("d/a.txt"))).toMatchObject({ type: "file", size: 2 });
            expect(await storage.stat(p("d"))).toMatchObject({ type: "directory" });
            expect(await storage.stat(p("nope"))).toBeUndefined();
            expect(await storage.stat(p("d/a.txt/below"))).toBeUndefined();
        });

        it("throws NotFound on load of a missing file", async () => {
            await expect((await make()).load(p("nope.txt"))).rejects.toThrow(NotFound);
        });

        it("ifAbsent refuses to overwrite", async () => {
            const storage = await make();
            await storage.save(p("x"), "first", { ifAbsent: true });
            await expect(storage.save(p("x"), "second", { ifAbsent: true })).rejects.toThrow(AlreadyExists);
            expect(text(await storage.load(p("x")))).toBe("first");
        });

        it("ifVersion refuses a stale write", async () => {
            const storage = await make();
            const first = await storage.save(p("x"), "1");
            const second = await storage.save(p("x"), "22", { ifVersion: first.version });
            await expect(storage.save(p("x"), "333", { ifVersion: first.version })).rejects.toThrow(VersionMismatch);
            expect((await storage.stat(p("x")))?.version).toBe(second.version);
            await expect(storage.save(p("missing"), "1", { ifVersion: first.version })).rejects.toThrow(VersionMismatch);
        });

        it("removes a file, and ignores a missing one", async () => {
            const storage = await make();
            await storage.save(p("x"), "1");
            await storage.remove(p("x"));
            await storage.remove(p("x"));
            expect(await storage.stat(p("x"))).toBeUndefined();
        });

        it("refuses to save to a directory-like path", async () => {
            const storage = (await make()).scope("devices/a");
            for (const target of [mount, `${mount}/`, `${mount}/.`, p("reports/")]) {
                await expect(storage.save(target, "x")).rejects.toThrow(PathConflict);
            }
            expect(await storage.ls(mount)).toEqual([]);
        });

        it("never has a file and a directory of the same name", async () => {
            const storage = await make();
            await storage.save(p("d/a"), "file");
            await expect(storage.save(p("d/a/b"), "x")).rejects.toThrow(PathConflict);
            await expect(storage.save(p("d"), "x")).rejects.toThrow(PathConflict);
            expect(await storage.ls(p("d"))).toEqual([{ name: "a", type: "file" }]);
            await storage.save(p("d/a"), "again");
        });

        it("cannot leave a scope", async () => {
            const storage = await make();
            await storage.save(p("b/x"), "secret");
            const scoped = storage.scope("a");
            await expect(scoped.load(p("../b/x"))).rejects.toThrow(OutsideScope);
            await scoped.save(p("y"), "mine");
            expect(text(await storage.load(p("a/y")))).toBe("mine");
        });
    });
}
