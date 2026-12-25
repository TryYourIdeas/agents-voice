import { describe, it, expect, vi, beforeEach } from "vitest";
import { chooseSaveFolder, getSaveFolder, writeNewFile } from "./saveFolder.ts";
import { loadFolder, storeFolder } from "./folderStore.ts";

vi.mock("./folderStore.ts", () => ({ loadFolder: vi.fn(), storeFolder: vi.fn() }));

function fakeFolder(existing: string[] = [], permission = "granted", requested = "granted") {
    const files = new Map<string, Uint8Array>(existing.map((name) => [name, new Uint8Array()]));
    return {
        files,
        name: "pending-organize",
        queryPermission: vi.fn(async () => permission),
        requestPermission: vi.fn(async () => requested),
        getFileHandle: vi.fn(async (name: string, options?: { create: boolean }) => {
            if (!options?.create && !files.has(name)) throw new DOMException("missing", "NotFoundError");
            return {
                createWritable: async () => ({
                    write: async (data: Uint8Array) => void files.set(name, data),
                    close: async () => {},
                }),
            };
        }),
    };
}
const asHandle = (folder: object) => folder as unknown as FileSystemDirectoryHandle;
const picker = vi.fn();

beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal("showDirectoryPicker", picker);
});

describe("getSaveFolder", () => {
    it("reuses the stored folder without asking", async () => {
        const stored = fakeFolder();
        vi.mocked(loadFolder).mockResolvedValue(asHandle(stored));

        expect(await getSaveFolder()).toBe(stored);
        expect(picker).not.toHaveBeenCalled();
    });

    it("asks for access again when Chrome dropped it", async () => {
        const stored = fakeFolder([], "prompt", "granted");
        vi.mocked(loadFolder).mockResolvedValue(asHandle(stored));

        expect(await getSaveFolder()).toBe(stored);
        expect(stored.requestPermission).toHaveBeenCalledWith({ mode: "readwrite" });
        expect(picker).not.toHaveBeenCalled();
    });

    it("opens the picker and stores the choice when there is no usable folder", async () => {
        const chosen = fakeFolder();
        picker.mockResolvedValue(chosen);
        vi.mocked(loadFolder).mockResolvedValue(asHandle(fakeFolder([], "prompt", "denied")));

        expect(await getSaveFolder()).toBe(chosen);
        expect(picker).toHaveBeenCalledWith({ mode: "readwrite" });
        expect(storeFolder).toHaveBeenCalledWith(chosen);
    });
});

describe("chooseSaveFolder", () => {
    it("returns undefined and stores nothing when the user closes the picker", async () => {
        picker.mockRejectedValue(new DOMException("closed", "AbortError"));

        expect(await chooseSaveFolder()).toBeUndefined();
        expect(storeFolder).not.toHaveBeenCalled();
    });

    it("passes on other picker errors", async () => {
        picker.mockRejectedValue(new DOMException("blocked", "SecurityError"));

        await expect(chooseSaveFolder()).rejects.toThrow("blocked");
    });
});

describe("writeNewFile", () => {
    it("writes the file and returns its name", async () => {
        const folder = fakeFolder();

        expect(await writeNewFile(asHandle(folder), "t.zip", new Uint8Array([1]))).toBe("t.zip");
        expect(folder.files.get("t.zip")).toEqual(new Uint8Array([1]));
    });

    it("never overwrites a file", async () => {
        const folder = fakeFolder(["t.zip", "t-2.zip"]);

        expect(await writeNewFile(asHandle(folder), "t.zip", new Uint8Array([1]))).toBe("t-3.zip");
        expect(folder.files.get("t.zip")).toEqual(new Uint8Array());
    });
});
