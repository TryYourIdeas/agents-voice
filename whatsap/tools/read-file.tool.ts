import { tool } from "langchain";
import { z } from "zod";
import { readFileSlice } from "../lib/read-file-slice.ts";
import { pdfToText } from "../lib/pdf-to-text.ts";
import { deviceStorage, S3_PATHS_HINT } from "../lib/device-storage.ts";

export const readFileTool = tool(
      async ({ file_path, offset }, config) => {
        const { storage, path } = deviceStorage(config, file_path);
        if (/\.pdf$/i.test(path)) {
          // A PDF is binary; return its text (in 20 KB pieces, offset in characters) instead of "%PDF-1.7 ...".
          const text = await pdfToText(await storage.load(path));
          const start = offset ?? 0;
          const piece = text.slice(start, start + 20_000);
          const more = start + piece.length < text.length;
          return piece + (more ? `\n[truncated: PDF text continues, call again with offset=${start + piece.length}]` : "");
        }
        return readFileSlice(storage, path, offset);
      },
      {
        name: "my_read_file",
        description: "Read a file, relative to this device's own directory, and return its content. PDFs are returned as extracted text. Large files are returned in pieces of about 20 KB: if the result ends with a [truncated ...] notice, call again with the given offset (in bytes) to continue. Never read logs.txt or other big files whole; use execute_bash (grep/tail) to search them. " + S3_PATHS_HINT,
        schema: z.object({
          file_path: z.string(),
          offset: z.number().int().min(0).optional().describe("Byte offset to start reading from (default 0)."),
        }),
      }
    );
