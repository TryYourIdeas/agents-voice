import { describe, it, expect } from "vitest";
import { AIMessage, HumanMessage, ToolMessage } from "@langchain/core/messages";
import { extractReplyText } from "./util.ts";

const call = (name: string) => [{ id: `c-${name}`, name, args: {} }];

describe("extractReplyText", () => {
    it("returns the single final answer", () => {
        expect(extractReplyText([new HumanMessage("hi"), new AIMessage("hello")])).toBe("hello");
    });

    it("keeps the evaluation written in the same step as a tool call, before the closing line", () => {
        const messages = [
            new HumanMessage("my story"),
            new AIMessage({ content: "I will load a skill", tool_calls: call("load_skill") }),
            new ToolMessage({ content: "Loaded skill", tool_call_id: "c-load_skill" }),
            new AIMessage({ content: "## Story Score\n8/10", tool_calls: call("my_write_file") }),
            new ToolMessage({ content: "Successfully wrote to file", tool_call_id: "c-my_write_file" }),
            new AIMessage("I've also updated your progress record."),
        ];
        expect(extractReplyText(messages)).toBe(
            "I will load a skill\n\n## Story Score\n8/10\n\nI've also updated your progress record."
        );
    });

    it("ignores steps with no text, including non-text content blocks", () => {
        const messages = [
            new HumanMessage("q"),
            new AIMessage({
                content: [{ type: "thinking", thinking: "hmm" }, { type: "input_json_delta", input_json_delta: "{}" } as any],
                tool_calls: call("search"),
            }),
            new ToolMessage({ content: "result", tool_call_id: "c-search" }),
            new AIMessage({ content: [{ type: "text", text: "  " }], tool_calls: call("search") }),
            new AIMessage([{ type: "thinking", thinking: "x" }, { type: "text", text: "the answer" }]),
        ];
        expect(extractReplyText(messages)).toBe("the answer");
    });

    it("leaves out earlier turns of the conversation and tool output", () => {
        const messages = [
            new HumanMessage("first"),
            new AIMessage("old answer"),
            new HumanMessage("second"),
            new AIMessage({ content: "working on it", tool_calls: call("t") }),
            new ToolMessage({ content: "tool output text", tool_call_id: "c-t" }),
            new AIMessage("new answer"),
        ];
        expect(extractReplyText(messages)).toBe("working on it\n\nnew answer");
    });

    it("falls back to the last message when the turn has no human message", () => {
        expect(extractReplyText([new AIMessage("only")])).toBe("only");
        expect(extractReplyText([])).toBe("");
    });

    it("returns an empty reply when the agent produced no text at all", () => {
        expect(extractReplyText([new HumanMessage("q"), new AIMessage({ content: "", tool_calls: call("t") })])).toBe("");
    });
});
