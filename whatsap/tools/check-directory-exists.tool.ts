import { tool } from "langchain";
import { z } from "zod";
import { deviceStorage, statDevicePath, S3_PATHS_HINT } from "../lib/device-storage.ts";

export const createCheckDirectoryExistsTool = (llm) => {
  const checkDirectoryExists = tool(
    async ({ directoryPath }, config) => {
      const stats = await statDevicePath(deviceStorage(config, directoryPath));
      if (!stats) {
        return `${directoryPath} is not a directory (does not exist)`;
      }
      const isDirectory = stats.type === "directory";
      return `${directoryPath} ${isDirectory ? "is" : "is not"} a directory (exists: ${isDirectory})`;
    },
    {
      name: "check_directory_exists",
      description: `Check if a directory exists, relative to this device's own directory. ${S3_PATHS_HINT}`,
      schema: z.object({
        directoryPath: z.string(),
      }),
    }
  );

  return checkDirectoryExists;
}
