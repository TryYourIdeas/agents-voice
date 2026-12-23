import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { NotConfigured, OutsideScope } from "./errors.ts";
import { createLocalDriver } from "./local-driver.ts";
import { createStorage } from "./storage.ts";
import { contract } from "./storage.contract.ts";

const tempDir = () => fs.mkdtemp(path.join(os.tmpdir(), "storage-"));
const make = async (dir?: string) => createStorage({ local: createLocalDriver(dir ?? (await tempDir())) });

contract("local", () => make(), "/local");

describe("paths", () => {
    it("treats a relative path as local", async () => {
        const storage = await make();
        await storage.save("notes/a.md", "x");
        expect(await storage.stat("/local/notes/a.md")).toMatchObject({ type: "file" });
    });

    it("rejects an absolute path under no mount", async () => {
        await expect((await make()).load("/etc/passwd")).rejects.toThrow(OutsideScope);
    });

    it("rejects a path that goes above its mount", async () => {
        await expect((await make()).load("/local/a/../../x")).rejects.toThrow(OutsideScope);
    });

    it("gives NotConfigured for /s3 without an s3 driver, and writes nothing", async () => {
        const dir = await tempDir();
        const storage = await make(dir);
        await expect(storage.save("/s3/a.md", "x")).rejects.toThrow(NotConfigured);
        expect(await fs.readdir(dir)).toEqual([]);
    });
});
