import { describe, it, expect, beforeEach, afterAll } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createCreateDirectoryTool } from "./create-directory.tool.ts";

const device = "zz-create-dir-test";
const deviceDir = path.resolve("devices", device);
const config = { configurable: { thread_id: `device:${device}:chat-id` } };

const remove = () => fs.rmSync(deviceDir, { recursive: true, force: true });
beforeEach(remove);
afterAll(remove);

describe("createDirectoryTool", () => {
    const tool = createCreateDirectoryTool(null as any);
    const isDirectory = (p: string) => fs.statSync(path.join(deviceDir, p)).isDirectory();

    it("creates a directory with a simple path, scoped under the device directory", async () => {
        expect(await tool.invoke({ directoryPath: "test-directory" }, config)).toBe("Successfully created directory: test-directory");
        expect(isDirectory("test-directory")).toBe(true);
    });

    it("creates nested directories when the parent doesn't exist", async () => {
        const directoryPath = "parent/child/grandchild";
        expect(await tool.invoke({ directoryPath }, config)).toBe(`Successfully created directory: ${directoryPath}`);
        expect(isDirectory(directoryPath)).toBe(true);
    });

    it("handles an empty directory path by scoping to the device directory itself", async () => {
        expect(await tool.invoke({ directoryPath: "" }, config)).toBe("Successfully created directory: ");
        expect(isDirectory(".")).toBe(true);
    });

    it("throws when the directory cannot be created", async () => {
        fs.mkdirSync(deviceDir, { recursive: true });
        fs.writeFileSync(path.join(deviceDir, "a-file"), "x");
        await expect(tool.invoke({ directoryPath: "a-file/below" }, config)).rejects.toThrow(/ENOTDIR|EEXIST/);
    });

    it("throws when there's no device context", async () => {
        await expect(tool.invoke({ directoryPath: "test-dir" }, {})).rejects.toThrow(/no device context/);
    });
});
