import { describe, it, expect } from "vitest";
import { AIMessage, HumanMessage, ToolMessage, type BaseMessage } from "@langchain/core/messages";
import { countMessages, selectOldest } from "./exchanges.ts";
import { createExtractNotesStrategy } from "./extract-notes.ts";
import { getStrategy, registerStrategy } from "./registry.ts";

const exchange = (i: number, o: { tool?: boolean } = {}): BaseMessage[] => [
    new HumanMessage(`q${i}`),
    ...(o.tool
        ? [new AIMessage({ content: "", tool_calls: [{ id: `c${i}`, name: "t", args: {} }] }), new ToolMessage({ content: "result", tool_call_id: `c${i}` })]
        : []),
    new AIMessage(`a${i}`),
];
const chat = (n: number, o: { tool?: boolean } = {}) => Array.from({ length: n }, (_, i) => exchange(i, o)).flat();

// Only invoke() is used by the strategy, so a recording stub stands in for the model.
const modelSaying = (reply: string) => {
    const prompts: string[] = [];
    const model = { invoke: async (p: string) => { prompts.push(p); return new AIMessage(reply); } } as any;
    return { model, prompts };
};
const extract = (reply: string, messages: BaseMessage[] = chat(1)) => {
    const stub = modelSaying(reply);
    return { ...stub, result: createExtractNotesStrategy().extract({ messages, userFacts: "", notes: "", model: stub.model }) };
};

describe("counting and selecting", () => {
    it("counts what is said, not tool steps", () => expect(countMessages(exchange(1, { tool: true }))).toBe(2));
    it("counts several text steps of one reply once", () => {
        expect(countMessages([new HumanMessage("q"), new AIMessage("loading"), new AIMessage("done")])).toBe(2);
    });
    it("does nothing below the trigger", () => expect(selectOldest(chat(4), 10, 5)).toBe(0));
    it("takes whole exchanges at the trigger", () => expect(selectOldest(chat(5), 10, 5)).toBe(6));
    it("keeps a tool call with its result", () => expect(selectOldest(chat(5, { tool: true }), 10, 5)).toBe(12));
    it("never takes the latest exchange", () => expect(selectOldest(chat(1), 2, 5)).toBe(0));
});

describe("extract-notes", () => {
    it("reads JSON wrapped in prose or a fence, one line per item", async () => {
        const { result } = extract('Sure:\n```json\n{"userFacts":["Name: Juan"],"notes":["v1 scored\\n3/10"]}\n```');
        expect(await result).toEqual({ userFacts: ["Name: Juan"], notes: ["v1 scored 3/10"] });
    });
    it("rejects an unreadable answer", async () => {
        await expect(extract("no idea").result).rejects.toThrow();
        await expect(extract('{"something":1}').result).rejects.toThrow();
    });
    it("sends [image] instead of image data, and cuts long tool results", async () => {
        const { prompts, result } = extract('{"userFacts":[],"notes":[]}', [
            new HumanMessage({ content: [{ type: "text", text: "look" }, { type: "image_url", image_url: { url: "data:image/png;base64,AAAABBBB" } }] }),
            new AIMessage({ content: "", tool_calls: [{ id: "c", name: "t", args: {} }] }),
            new ToolMessage({ content: "x".repeat(2000), tool_call_id: "c" }),
            new AIMessage("a picture"),
        ]);
        await result;
        expect(prompts[0]).toContain("[image]");
        expect(prompts[0]).not.toContain("AAAABBBB");
        expect(prompts[0]).not.toContain("x".repeat(501));
        expect(prompts[0]).toMatch(/never guess the user's name/i);
    });
});

describe("extract-notes with a small model's answers", () => {
    it("keeps items returned as objects instead of dropping them", async () => {
        const { result } = extract('{"userFacts":[{"fact":"Name is Juan"}],"notes":[{"topic":"pitch v1","score":3}]}');
        expect(await result).toEqual({ userFacts: ["Name is Juan"], notes: ["pitch v1; 3"] });
    });
    it("rejects an item it cannot turn into text, so nothing is removed", async () => {
        await expect(extract('{"userFacts":[null],"notes":[]}').result).rejects.toThrow();
        await expect(extract('{"userFacts":[],"notes":[{}]}').result).rejects.toThrow();
    });
    it.each([
        'I noted {the score}.\n```json\n{"userFacts":[],"notes":["n"]}\n```',
        '{"userFacts":[],"notes":["n"]}\nUse {} for empty.',
        '<think>{"userFacts":["guess"],"notes":[]}</think>{"userFacts":[],"notes":["n"]}',
    ])("finds the answer among other braces: %s", async (reply) => {
        expect(await extract(reply).result).toEqual({ userFacts: [], notes: ["n"] });
    });
});

describe("registry", () => {
    it("selects a registered strategy by env, and none turns it off", () => {
        registerStrategy("mine", () => ({ name: "mine", select: () => 0, extract: async () => ({ userFacts: [], notes: [] }) }));
        expect(getStrategy({ CONVERSATION_COMPACTION_STRATEGY: "mine" } as any)?.name).toBe("mine");
        expect(getStrategy({} as any)?.name).toBe("extract-notes");
        expect(getStrategy({ CONVERSATION_COMPACTION_STRATEGY: "none" } as any)).toBeUndefined();
        expect(() => getStrategy({ CONVERSATION_COMPACTION_STRATEGY: "x" } as any)).toThrow(/extract-notes/);
    });
    it("reads trigger and count from the env", () => {
        const s = getStrategy({ CONVERSATION_COMPACTION_TRIGGER: "4", CONVERSATION_COMPACTION_COUNT: "2" } as any)!;
        expect(getStrategy({} as any)!.select(chat(2))).toBe(0);
        process.env.CONVERSATION_COMPACTION_TRIGGER = "4";
        process.env.CONVERSATION_COMPACTION_COUNT = "2";
        try { expect(getStrategy()!.select(chat(2))).toBe(2); } finally {
            delete process.env.CONVERSATION_COMPACTION_TRIGGER;
            delete process.env.CONVERSATION_COMPACTION_COUNT;
        }
        expect(s.select(chat(2))).toBe(2);
    });
});
