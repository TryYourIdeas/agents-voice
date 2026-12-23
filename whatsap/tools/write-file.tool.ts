import { tool } from "langchain";
import { z } from "zod";
import { deviceStorage, placeNote, S3_PATHS_HINT } from "../lib/device-storage.ts";

export const writeFileTool = tool(
  async ({ file_path, content }, config) => {
    const { storage, path, onS3 } = deviceStorage(config, file_path);
    await storage.save(path, content);
    return `Successfully wrote to file: ${file_path}${placeNote(file_path, onS3)}`;
  },
  {
    name: "my_write_file",
    description: `Write content to a file, relative to this device's own directory — the file (and any missing parent directories) is created there. ${S3_PATHS_HINT}`,
    schema: z.object({
      file_path: z.string(),
      content: z.string(),
    }),
  }
);
