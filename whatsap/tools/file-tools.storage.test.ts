import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// With `fake.s3Dir` set, /s3 is a temporary directory; otherwise the real configuration applies (none in tests).
const fake = vi.hoisted(() => ({ s3Dir: undefined as string | undefined }));
vi.mock("@jlabrada/storage", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@jlabrada/storage")>();
    return {
        ...actual,
        storageFromEnv: (env: NodeJS.ProcessEnv, localRoot: string) =>
            fake.s3Dir
                ? actual.createStorage({ local: actual.createLocalDriver(localRoot), s3: actual.createLocalDriver(fake.s3Dir) })
                : actual.storageFromEnv(env, localRoot),
    };
});

import { writeFileTool } from "./write-file.tool.ts";
import { readFileTool } from "./read-file.tool.ts";
import { createListDirectoryTool } from "./list-directory.tools.ts";
import { createCreateDirectoryTool } from "./create-directory.tool.ts";
import { createCheckDirectoryExistsTool } from "./check-directory-exists.tool.ts";
import { downloadFileTool } from "./downloadFile.tool.ts";

const device = "zz-storage-test";
const deviceDir = path.resolve("devices", device);
const config = { configurable: { thread_id: `device:${device}:chat` } };
const temporary: string[] = [];
const withS3 = () => {
    fake.s3Dir = fs.mkdtempSync(path.join(os.tmpdir(), "fake-s3-"));
    temporary.push(fake.s3Dir);
    return fake.s3Dir;
};

beforeEach(() => {
    fake.s3Dir = undefined;
    delete process.env.STORAGE_S3_BUCKET;
    fs.rmSync(deviceDir, { recursive: true, force: true });
});
afterAll(() => {
    for (const dir of [deviceDir, ...temporary]) fs.rmSync(dir, { recursive: true, force: true });
});

describe("file tools and storage", () => {
    it("writes and reads a local file", async () => {
        expect(await writeFileTool.invoke({ file_path: "a.md", content: "hi" }, config)).toBe("Successfully wrote to file: a.md");
        expect(fs.readFileSync(path.join(deviceDir, "a.md"), "utf-8")).toBe("hi");
        expect(await readFileTool.invoke({ file_path: "a.md" }, config)).toBe("hi");
    });

    it("fails for /s3 when S3 is not configured, and writes nothing locally", async () => {
        await expect(writeFileTool.invoke({ file_path: "/s3/a.md", content: "hi" }, config)).rejects.toThrow(/not configured/);
        expect(fs.existsSync(deviceDir)).toBe(false);
    });

    it("says that an S3 write went to S3, under the device prefix", async () => {
        const s3 = withS3();
        expect(await writeFileTool.invoke({ file_path: "/s3/r/a.md", content: "hi" }, config)).toBe("Successfully wrote to file: /s3/r/a.md (Amazon S3)");
        expect(fs.readFileSync(path.join(s3, "devices", device, "r", "a.md"), "utf-8")).toBe("hi");
        expect(await readFileTool.invoke({ file_path: "/s3/r/a.md" }, config)).toBe("hi");
    });

    it("says that s3/x.md is a local file", async () => {
        expect(await writeFileTool.invoke({ file_path: "s3/x.md", content: "hi" }, config))
            .toBe("Successfully wrote to file: s3/x.md (local disk; use /s3/... for Amazon S3)");
    });

    it("gives a clear error for a missing file", async () => {
        await expect(readFileTool.invoke({ file_path: "nope.md" }, config)).rejects.toThrow(/does not exist/);
    });
});

describe("directory and download tools and storage", () => {
    const list = createListDirectoryTool(null as any);
    const create = createCreateDirectoryTool(null as any);
    const check = createCheckDirectoryExistsTool(null as any);
    const write = (file_path: string) => writeFileTool.invoke({ file_path, content: "x" }, config);

    it("lists names, sorted", async () => {
        await write("d/sub/b.md");
        await write("d/a.md");
        expect(await list.invoke({ directoryPath: "d" }, config)).toEqual(["a.md", "sub"]);
    });

    it("keeps the errors for a missing directory and for a file", async () => {
        await write("a.md");
        await expect(list.invoke({ directoryPath: "nope" }, config)).rejects.toThrow(/Directory does not exist/);
        await expect(list.invoke({ directoryPath: "a.md" }, config)).rejects.toThrow(/Path is not a directory/);
    });

    it("lists the device root on S3 when the device has no files there", async () => {
        withS3();
        expect(await list.invoke({ directoryPath: "/s3" }, config)).toEqual([]);
    });

    it("create_directory on /s3 succeeds", async () => {
        withS3();
        expect(await create.invoke({ directoryPath: "/s3/reports" }, config)).toBe("Successfully created directory: /s3/reports");
        expect(fs.existsSync(deviceDir)).toBe(false);
    });

    it("check_directory_exists answers for /s3", async () => {
        withS3();
        expect(await check.invoke({ directoryPath: "/s3/r" }, config)).toBe("/s3/r is not a directory (does not exist)");
        await write("/s3/r/a.md");
        expect(await check.invoke({ directoryPath: "/s3/r" }, config)).toBe("/s3/r is a directory (exists: true)");
    });

    it("download_file saves bytes to /s3", async () => {
        const s3 = withS3();
        vi.stubGlobal("fetch", vi.fn(async () => new Response(new Uint8Array([0, 255, 10]))));
        const reply = await downloadFileTool.invoke({ url: "https://example.com/f.bin", destination_path: "/s3/f.bin" }, config);
        vi.unstubAllGlobals();
        expect(reply).toBe("Successfully downloaded file from https://example.com/f.bin to /s3/f.bin (Amazon S3)");
        expect([...fs.readFileSync(path.join(s3, "devices", device, "f.bin"))]).toEqual([0, 255, 10]);
    });
});
