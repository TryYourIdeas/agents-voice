import "dotenv/config";
import { createAgent } from "langchain";
import { MemorySaver } from "@langchain/langgraph";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { readFileSync } from "node:fs";

import { readFileTool } from "./tools/read-file.tool.ts";
import { writeFileTool } from "./tools/write-file.tool.ts";
import { listDirectoryTool } from "./tools/list-directory.tool.ts";
import { createDirectoryTool } from "./tools/create-directory.tool.ts";
import { executeBashTool } from "./tools/execute-bash.tool.ts";
import { webSearchTool } from "./tools/web-search.tool.ts";
import { createChatModel, extractText } from "./model.ts";
import { agentLogsMiddleware, createSkillMiddleware, createLogModelCallMiddleware } from "langchain-agent-kit";

const model = createChatModel();

const systemPrompt = readFileSync(new URL("./prompts/executer-system.md", import.meta.url), "utf-8");
const checkpointer = new MemorySaver();
const skillMiddleware = createSkillMiddleware("./skills");
const logModelCallMiddleware = createLogModelCallMiddleware({ prefix: "[ai-extension]", truncate: 500 });

const agent = createAgent({
    model,
    tools: [readFileTool, writeFileTool, listDirectoryTool, createDirectoryTool, executeBashTool, webSearchTool],
    checkpointer,
    systemPrompt: new SystemMessage(systemPrompt),
    middleware: [skillMiddleware, logModelCallMiddleware, agentLogsMiddleware],
});

// message is the user's chat text, already combined with any formatted page
// context (see context.ts) by the http layer before this is called.
export async function callAgent(message: string, threadId: string): Promise<string> {
    const result = await agent.invoke(
        { messages: [new HumanMessage(message)] },
        { recursionLimit: 100, configurable: { thread_id: threadId } }
    );
    const { messages } = result;
    return extractText(messages[messages.length - 1].content);
}
