import { tool } from "langchain";
import { z } from "zod";
import { deviceStorage, placeNote, S3_PATHS_HINT } from "../lib/device-storage.ts";

export const downloadFileTool = tool(
  async ({ url, destination_path }, config) => {
    const response = await fetch(url);

    if (!response.ok) {
      throw new Error(`Failed to download file: ${response.status} ${response.statusText}`);
    }

    const fileContent = Buffer.from(await response.arrayBuffer());

    const { storage, path, onS3 } = deviceStorage(config, destination_path);
    await storage.save(path, fileContent);

    return `Successfully downloaded file from ${url} to ${destination_path}${placeNote(destination_path, onS3)}`;
  },
  {
    name: "download_file",
    description: `Download a file from a URL and save it, relative to this device's own directory. Use this to fetch files from the internet. ${S3_PATHS_HINT}`,
    schema: z.object({
      url: z.string().url().describe("The URL of the file to download"),
      destination_path: z.string().describe("Where to save the file, relative to this device's own directory"),
    }),
  }
);
