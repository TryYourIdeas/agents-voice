// lib/read-file-slice.ts
//
// Bounded file reads for the my_read_file tool. A tool result goes straight into
// the model's context, so reading a huge file whole (e.g. logs.txt at ~25 MB)
// overflows it and the whole request fails. Reads at most `maxBytes` from
// `offset` and appends a notice telling the model how to page on.

import { NotFound, type Storage } from "@jlabrada/storage";

export const DEFAULT_READ_MAX_BYTES = Number(process.env.READ_FILE_MAX_BYTES) || 20_000;

export async function readFileSlice(
    storage: Storage,
    path: string,
    offset = 0,
    maxBytes: number = DEFAULT_READ_MAX_BYTES,
): Promise<string> {
    const start = Math.max(0, Math.floor(offset));
    const stats = await storage.stat(path);
    if (stats?.type !== "file") throw new NotFound(`File does not exist: ${path}`);
    const { size } = stats;
    if (start >= size && size > 0) {
        return `[offset ${start} is past the end of the file (${size} bytes)]`;
    }
    const bytes = await storage.load(path, { offset: start, length: Math.min(maxBytes, Math.max(0, size - start)) });
    const text = Buffer.from(bytes).toString("utf-8");
    const end = start + bytes.length;
    if (end >= size) return text;
    return `${text}\n\n[truncated: showed bytes ${start}-${end} of ${size}. Call my_read_file again with offset=${end} to continue, or use execute_bash (grep/tail) to search the file instead of reading it all.]`;
}
