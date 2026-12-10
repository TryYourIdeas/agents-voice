import { describe, it, expect, vi, afterEach } from "vitest";
import { createAgent, fakeModel, tool } from "langchain";
import { AIMessage, HumanMessage } from "@langchain/core/messages";
import { MemorySaver } from "@langchain/langgraph";
import { z } from "zod";
import { thinkingNoticeMiddleware } from "./thinking-notice-middleware.ts";
import { setWhatsAppClient } from "../lib/whatsapp-client.ts";

const noop = tool(async () => "ok", { name: "noop", description: "d", schema: z.object({}) });

// Runs a real agent with a scripted model that makes one tool call, then answers: two LLM calls.
async function run(threadId: string, sendMessage = vi.fn(async () => ({}))) {
    setWhatsAppClient("dev1", { sendMessage });
    const model: any = fakeModel()
        .respondWithTools([{ id: "c1", name: "noop", args: {} }])
        .respond(new AIMessage("done"));
    const agent = createAgent({ model, tools: [noop], checkpointer: new MemorySaver(), middleware: [thinkingNoticeMiddleware] });
    const result = await agent.invoke({ messages: [new HumanMessage("go")] }, { configurable: { thread_id: threadId } });
    return { sendMessage, answer: result.messages.at(-1)?.content };
}

afterEach(() => {
    delete process.env.THINKING_MESSAGE;
    vi.restoreAllMocks();
});

describe("thinkingNoticeMiddleware", () => {
    it("sends the notice to the chat before every LLM call", async () => {
        const { sendMessage } = await run("device:dev1:123@lid");
        expect(sendMessage.mock.calls).toEqual([["123@lid", "thinking..."], ["123@lid", "thinking..."]]);
    });
    it("sends it to the same chat for a named (sub)agent", async () => {
        const { sendMessage } = await run("device:dev1:agent:mail:123@lid");
        expect(sendMessage).toHaveBeenCalledWith("123@lid", "thinking...");
    });
    it("stays silent for scheduled runs, including their sub-agents", async () => {
        expect((await run("device:dev1:scheduled:news:1")).sendMessage).not.toHaveBeenCalled();
        expect((await run("device:dev1:agent:mail:scheduled:news:1")).sendMessage).not.toHaveBeenCalled();
    });
    it("takes the text from THINKING_MESSAGE, and an empty value turns it off", async () => {
        process.env.THINKING_MESSAGE = "pensando...";
        expect((await run("device:dev1:c")).sendMessage).toHaveBeenCalledWith("c", "pensando...");
        process.env.THINKING_MESSAGE = "";
        expect((await run("device:dev1:c")).sendMessage).not.toHaveBeenCalled();
    });
    it("never breaks the run when sending fails", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        const { answer } = await run("device:dev1:c", vi.fn(async () => { throw new Error("detached Frame"); }));
        expect(answer).toBe("done");
    });
});
