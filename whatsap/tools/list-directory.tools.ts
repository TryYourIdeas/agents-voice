/**
 * Lists all files in a given directory, relative to the calling device's
 * own directory (see lib/device-storage.ts).
 */

import { tool } from "langchain";
import { z } from "zod";
import { deviceStorage, statDevicePath, S3_PATHS_HINT } from "../lib/device-storage.ts";

export const createListDirectoryTool = (llm) => {
    const listDirectory = tool(
        async ({ directoryPath }, config) => {
          if (!directoryPath) {
            throw new Error('Directory path cannot be empty');
          }

          const target = deviceStorage(config, directoryPath);
          const stats = await statDevicePath(target);

          if (!stats) {
            throw new Error(`Directory does not exist: ${directoryPath}`);
          }
          if (stats.type !== "directory") {
            throw new Error(`Path is not a directory: ${directoryPath}`);
          }

          return (await target.storage.ls(target.path)).map((entry) => entry.name);
        },
        {
            name: "list_directory",
            description: `List all files and subdirectories in a given directory, relative to this device's own directory. ${S3_PATHS_HINT}`,
            schema: z.object({
                directoryPath: z.string().describe("Path to the directory to list files from")
            })
        }
    );
    return listDirectory;
};
