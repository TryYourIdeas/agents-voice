import { describe, it, expect } from "vitest";
import { AIMessage, HumanMessage } from "@langchain/core/messages";
import { leakedToolCallMiddleware } from "./leaked-tool-call-middleware.ts";
import { extractReplyText, leakedToolCallName } from "../util.ts";

const leak = "<tool_call>\n<function=read_file>\n<parameter=file_path>\nai-news/index.md\n</parameter>\n</function>\n</tool_call>";
const run = (reply: AIMessage) => (leakedToolCallMiddleware as any).wrapModelCall({}, async () => reply);

describe("leakedToolCallMiddleware", () => {
    it("fails a turn that would end on a tool call written as text", async () => {
        await expect(run(new AIMessage(`Now writing the story files.${leak}`))).rejects.toThrow(/tool call as text.*read_file/);
    });

    it("lets the run go on when another tool call was really made", async () => {
        const reply = new AIMessage({ content: leak, tool_calls: [{ id: "1", name: "load_skill", args: {} }] });
        await expect(run(reply)).resolves.toBe(reply);
    });

    it("accepts a normal reply, and one that only quotes the syntax as code", async () => {
        for (const text of ["All done", `This was in the chat:\n\`\`\`\n${leak}\n\`\`\``, "The `<tool_call>` tag"]) {
            expect(leakedToolCallName(text)).toBeUndefined();
            await expect(run(new AIMessage(text))).resolves.toBeDefined();
        }
    });
});

describe("extractReplyText", () => {
    it("drops a tool call written as text and keeps the rest", () => {
        const reply = extractReplyText([new HumanMessage("q"), new AIMessage(`Checking.${leak}`), new AIMessage(leak), new AIMessage("Done")] as any);
        expect(reply).toBe("Checking.\n\nDone");
    });
});
