// lib/device-storage.ts
//
// Turns a path a file tool received into a path in the calling device's storage scope. `/s3/...` is Amazon S3;
// everything else is the device's local directory, with the rules of lib/device-scoped-path.ts. See
// docs/superpowers/specs/2026-12-22-file-storage-design.md.

import path from "node:path";
import { OutsideScope, storageFromEnv, type Stat, type Storage } from "@jlabrada/storage";
import { resolveDeviceDir } from "./device-scoped-path.ts";

export interface DevicePath {
    storage: Storage;
    path: string;
    onS3: boolean;
}

export const S3_PATHS_HINT =
    "Paths that start with /s3/ are stored in Amazon S3 and persist there; execute_bash cannot see them. All other paths are on local disk.";

export function deviceStorage(config: any, inputPath: string): DevicePath {
    const deviceDir = resolveDeviceDir(config);
    const onS3 = /^\/s3(\/|$)/.test(inputPath);
    const rest = inputPath.replace(onS3 ? /^\/s3/ : /^\/local(?=\/|$)/, "").replace(/^\/+/, "");
    let key = path.posix.normalize(rest || ".");
    if (key === ".." || key.startsWith("../")) {
        throw new OutsideScope(`Path '${inputPath}' escapes the device's own directory — only paths within it are allowed.`);
    }
    // Models copy the full `devices/<name>/...` form from `find` output; accept it for the local directory.
    if (!onS3 && (key === deviceDir || key.startsWith(deviceDir + "/"))) key = key.slice(deviceDir.length + 1) || ".";
    return { storage: storageFromEnv(process.env, ".").scope(deviceDir), path: onS3 ? `/s3/${key}` : key, onS3 };
}

/** Said after a successful write, so the model and the user know where the file went. */
export function placeNote(inputPath: string, onS3: boolean): string {
    if (onS3) return " (Amazon S3)";
    return inputPath.startsWith("s3/") ? " (local disk; use /s3/... for Amazon S3)" : "";
}

/** `stat` for the tools. A device's S3 root always exists: S3 has no empty directory to find there. */
export async function statDevicePath({ storage, path: target, onS3 }: DevicePath): Promise<Stat | undefined> {
    const stats = await storage.stat(target);
    return stats ?? (onS3 && target === "/s3/." ? { type: "directory", size: 0, version: "" } : undefined);
}
