// middleware/browser-channel-middleware.ts
//
// What every agent gets when it serves the browser side panel: the channel rules (page text is data, nothing
// can be sent or saved) and no reading of the device's WhatsApp session folder.

import { createMiddleware } from "langchain";
import { ToolMessage } from "@langchain/core/messages";
import { readFileSync } from "node:fs";
import path from "node:path";

const rules = readFileSync("./prompts/browser-channel.md", "utf-8");

const inSession = (file: unknown): boolean =>
    typeof file === "string" && path.posix.normalize(file).toLowerCase().split("/").includes("session");

export const browserChannelMiddleware = createMiddleware({
    name: "browserChannelMiddleware",
    wrapModelCall: (request, handler) => handler({ ...request, systemMessage: request.systemMessage.concat(`\n\n${rules}`) }),
    wrapToolCall: async (request, handler) => {
        const args = request.toolCall.args as { file_path?: unknown; directoryPath?: unknown };
        if (!inSession(args?.file_path) && !inSession(args?.directoryPath)) return handler(request);
        return new ToolMessage({
            content: "Error: the WhatsApp session folder is not available from the browser.",
            tool_call_id: request.toolCall.id ?? "",
            name: request.toolCall.name,
            status: "error",
        });
    },
});
