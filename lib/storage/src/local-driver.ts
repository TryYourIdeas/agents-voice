import type { BigIntStats } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { AlreadyExists, NotFound, PathConflict, VersionMismatch } from "./errors.ts";
import type { Driver, Entry } from "./types.ts";

const code = (error: unknown) => (error as NodeJS.ErrnoException).code;
const isMissing = (error: unknown) => code(error) === "ENOENT" || code(error) === "ENOTDIR";
const versionOf = (stats: BigIntStats) => `${stats.mtimeNs}-${stats.size}`;
const byName = (a: Entry, b: Entry) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

export function createLocalDriver(rootDir: string): Driver {
    const root = path.resolve(rootDir);
    const fileOf = (key: string) => path.join(root, key);

    const statOf = async (key: string): Promise<BigIntStats | undefined> => {
        try {
            return await fs.stat(fileOf(key), { bigint: true });
        } catch (error) {
            if (isMissing(error)) return undefined;
            throw error;
        }
    };

    return {
        async save(key, data, options = {}) {
            const file = fileOf(key);
            if (options.ifVersion !== undefined) {
                // Not atomic between processes: a writer can slip in between this check and the write.
                const current = await statOf(key);
                if (!current || versionOf(current) !== options.ifVersion) throw new VersionMismatch(`File changed: ${key}`);
            }
            try {
                await fs.mkdir(path.dirname(file), { recursive: true });
            } catch (error) {
                if (code(error) === "EEXIST" || code(error) === "ENOTDIR") throw new PathConflict(`A file is in the way of: ${key}`);
                throw error;
            }
            try {
                await fs.writeFile(file, data, { flag: options.ifAbsent ? "wx" : "w" });
            } catch (error) {
                if (code(error) === "EEXIST") throw new AlreadyExists(`File already exists: ${key}`);
                if (code(error) === "EISDIR") throw new PathConflict(`A directory has this name: ${key}`);
                throw error;
            }
            return { version: versionOf(await fs.stat(file, { bigint: true })) };
        },

        async load(key, { offset = 0, length } = {}) {
            try {
                if (offset === 0 && length === undefined) return await fs.readFile(fileOf(key));
                const handle = await fs.open(fileOf(key), "r");
                try {
                    const { size } = await handle.stat();
                    const wanted = Math.max(0, Math.min(length ?? size, size - offset));
                    const buffer = Buffer.alloc(wanted);
                    const { bytesRead } = await handle.read(buffer, 0, wanted, offset);
                    return buffer.subarray(0, bytesRead);
                } finally {
                    await handle.close();
                }
            } catch (error) {
                if (isMissing(error) || code(error) === "EISDIR") throw new NotFound(`File does not exist: ${key}`);
                throw error;
            }
        },

        async stat(key) {
            const stats = await statOf(key);
            if (!stats) return undefined;
            return { type: stats.isDirectory() ? "directory" : "file", size: Number(stats.size), version: versionOf(stats) };
        },

        async ls(key) {
            try {
                const entries = await fs.readdir(fileOf(key), { withFileTypes: true });
                return entries.map((e): Entry => ({ name: e.name, type: e.isDirectory() ? "directory" : "file" })).sort(byName);
            } catch (error) {
                if (isMissing(error)) return [];
                throw error;
            }
        },

        async makeDirectory(key) {
            await fs.mkdir(fileOf(key), { recursive: true });
        },

        async remove(key) {
            try {
                await fs.unlink(fileOf(key));
            } catch (error) {
                if (!isMissing(error)) throw error;
            }
        },
    };
}
