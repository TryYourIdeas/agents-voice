import { tool } from "langchain";
import { z } from "zod";
import { deviceStorage, S3_PATHS_HINT } from "../lib/device-storage.ts";

export const createCreateDirectoryTool = (llm) => {
  const createDirectory = tool(
    async ({ directoryPath }, config) => {
      const { storage, path } = deviceStorage(config, directoryPath);
      await storage.makeDirectory(path);
      return `Successfully created directory: ${directoryPath}`;
    },
    {
      name: "create_directory",
      description: `Create a directory, relative to this device's own directory. ${S3_PATHS_HINT}`,
      schema: z.object({
        directoryPath: z.string(),
      }),
    }
  );

  return createDirectory;
}
