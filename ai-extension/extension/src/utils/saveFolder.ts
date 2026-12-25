// The folder on the user's computer that "Save as Markdown" writes to. Both functions that can open
// the picker or a permission prompt must be called directly from a click.
import { loadFolder, storeFolder } from "./folderStore.ts";

const MODE = { mode: "readwrite" } as const;

/** Undefined when the user closes the picker. */
export async function chooseSaveFolder(): Promise<FileSystemDirectoryHandle | undefined> {
    let folder: FileSystemDirectoryHandle;
    try {
        folder = await showDirectoryPicker(MODE);
    } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return undefined;
        throw error;
    }
    await storeFolder(folder);
    return folder;
}

export async function getSaveFolder(): Promise<FileSystemDirectoryHandle | undefined> {
    const stored = await loadFolder();
    if (stored) {
        if ((await stored.queryPermission(MODE)) === "granted") return stored;
        if ((await stored.requestPermission(MODE)) === "granted") return stored;
    }
    return chooseSaveFolder();
}

async function exists(folder: FileSystemDirectoryHandle, name: string): Promise<boolean> {
    try {
        await folder.getFileHandle(name);
        return true;
    } catch (error) {
        if (error instanceof DOMException && error.name === "NotFoundError") return false;
        throw error;
    }
}

/** Writes the file under a free name ("page.zip", then "page-2.zip", …) and returns that name. */
export async function writeNewFile(folder: FileSystemDirectoryHandle, name: string, data: Uint8Array): Promise<string> {
    const dot = name.lastIndexOf(".");
    let free = name;
    for (let n = 2; await exists(folder, free); n++) free = `${name.slice(0, dot)}-${n}${name.slice(dot)}`;

    const writable = await (await folder.getFileHandle(free, { create: true })).createWritable();
    await writable.write(data as Uint8Array<ArrayBuffer>);
    await writable.close();
    return free;
}
