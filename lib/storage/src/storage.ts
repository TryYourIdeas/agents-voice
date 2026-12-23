// Path rules: which mount a storage path selects, and what a scope may reach.
import path from "node:path";
import { NotConfigured, OutsideScope, PathConflict } from "./errors.ts";
import type { Driver, Storage } from "./types.ts";

type Mount = "local" | "s3";

// Normalised path relative to a mount or scope; "" is its root. `..` must not climb above it.
function toKey(relative: string, original: string): string {
    const normalized = path.posix.normalize(relative || ".").replace(/\/+$/, "");
    if (normalized === ".." || normalized.startsWith("../")) {
        throw new OutsideScope(`Path '${original}' goes above its storage root.`);
    }
    return normalized === "." ? "" : normalized;
}

function parse(input: string): { mount: Mount; key: string } {
    const mounted = /^\/(local|s3)(?:\/(.*))?$/s.exec(input);
    if (mounted) return { mount: mounted[1] as Mount, key: toKey((mounted[2] ?? "").replace(/^\/+/, ""), input) };
    if (input.startsWith("/")) throw new OutsideScope(`Path '${input}' is under no storage mount (/local or /s3).`);
    return { mount: "local", key: toKey(input, input) };
}

export function createStorage(mounts: { local: Driver; s3?: Driver }, prefix = ""): Storage {
    const at = (input: string): { driver: Driver; key: string } => {
        const { mount, key } = parse(input);
        const driver = mounts[mount];
        if (!driver) throw new NotConfigured("S3 storage is not configured (set STORAGE_S3_BUCKET).");
        return { driver, key: [prefix, key].filter(Boolean).join("/") };
    };
    return {
        save: async (p, data, options) => {
            const { driver, key } = at(p);
            // "reports/", a mount and a scope root name directories: a file there would hide them.
            const own = parse(p).key;
            if (!own || p.endsWith("/") || p.endsWith("/.")) throw new PathConflict(`Path '${p}' names a directory, not a file.`);
            return driver.save(key, data, options);
        },
        load: async (p, options) => {
            const { driver, key } = at(p);
            return driver.load(key, options);
        },
        stat: async (p) => {
            const { driver, key } = at(p);
            return driver.stat(key);
        },
        ls: async (p) => {
            const { driver, key } = at(p);
            return driver.ls(key);
        },
        makeDirectory: async (p) => {
            const { driver, key } = at(p);
            return driver.makeDirectory(key);
        },
        remove: async (p) => {
            const { driver, key } = at(p);
            return driver.remove(key);
        },
        scope: (subPath) => createStorage(mounts, [prefix, toKey(subPath, subPath)].filter(Boolean).join("/")),
    };
}
