import { describe, it, expect, afterAll, beforeEach } from "vitest";
import fs from "node:fs";
import { fakeModel } from "langchain";
import { AIMessage, HumanMessage } from "@langchain/core/messages";
import { MemorySaver } from "@langchain/langgraph";
import { buildNamedAgent, clearSession } from "../named-agents.ts";
import { buildDefaultAgent } from "../agent.ts";
import { saveExtraction, readMemory } from "../lib/compaction/memory-store.ts";
import { runTurn, compactThread } from "../lib/compaction/runner.ts";

const DEVICE = "compaction-it";
const wipe = () => fs.rmSync(`devices/${DEVICE}`, { recursive: true, force: true });
beforeEach(wipe);
afterAll(wipe);

const key = (chatId: string) => ({ device: DEVICE, agent: "pitch-coach", chatId });
const saved = { userFacts: ["Name: Juan"], notes: ["v1 scored 3/10"] };

// Runs one turn of a real agent (its whole middleware stack) and returns the system prompt the model got.
async function systemPrompt(build: (o: any) => any, thread: string): Promise<string> {
    const model = fakeModel().respond(new AIMessage("ok"));
    const agent = build({ model, checkpointer: new MemorySaver() });
    await agent.invoke({ messages: [new HumanMessage("hi")] }, { configurable: { thread_id: thread } });
    return String(model.calls[0].messages[0].text);
}
const coach = (o: any) => buildNamedAgent(DEVICE, "pitch-coach", o);

describe("saved memory in the system prompt", () => {
    it("adds saved facts and notes to a named agent", async () => {
        saveExtraction(key("1@lid"), saved);
        const prompt = await systemPrompt(coach, `device:${DEVICE}:agent:pitch-coach:1@lid`);
        expect(prompt).toContain("Name: Juan");
        expect(prompt).toContain("v1 scored 3/10");
    });
    it("gives the default agent the facts, but not another agent's notes", async () => {
        saveExtraction(key("1@lid"), saved);
        const prompt = await systemPrompt((o) => buildDefaultAgent(DEVICE, o), `device:${DEVICE}:1@lid`);
        expect(prompt).toContain("Name: Juan");
        expect(prompt).not.toContain("v1 scored 3/10");
    });
    it("adds no memory sections when nothing is saved", async () => {
        const prompt = await systemPrompt(coach, `device:${DEVICE}:agent:pitch-coach:1@lid`);
        expect(prompt).not.toContain("## About the user");
        expect(prompt).not.toContain("## Earlier in this conversation");
    });
    it("tells agents to save names at once", async () => {
        const prompt = await systemPrompt(coach, `device:${DEVICE}:agent:pitch-coach:1@lid`);
        expect(prompt).toContain("remember_user_fact");
        expect(prompt).toMatch(/never guess the user's name/i);
    });
    it("keeps personal facts out of group chats", async () => {
        saveExtraction(key("1@lid"), saved);
        saveExtraction(key("9@g.us"), { userFacts: [], notes: ["group note"] });
        const prompt = await systemPrompt(coach, `device:${DEVICE}:agent:pitch-coach:9@g.us`);
        expect(prompt).not.toContain("Name: Juan");
        expect(prompt).not.toContain("## Names and people");
        expect(prompt).toContain("group note");
    });
});

// The file tools overwrite, so names are saved with an append-only tool instead.
describe("remember_user_fact", () => {
    async function remember(build: (o: any) => any, thread: string) {
        const model = fakeModel()
            .respondWithTools([{ id: "r1", name: "remember_user_fact", args: { fact: "Humberto is the user's manager" } }])
            .respond(new AIMessage("ok"));
        const agent = build({ model, checkpointer: new MemorySaver() });
        const r = await agent.invoke({ messages: [new HumanMessage("hi")] }, { configurable: { thread_id: thread } });
        return String(r.messages.find((m: any) => m.getType() === "tool")?.content);
    }
    const mail = (o: any) => buildNamedAgent(DEVICE, "mail", o); // has no file-writing tool

    it("appends to the saved facts, also for an agent without file tools", async () => {
        saveExtraction(key("1@lid"), saved);
        await remember(mail, `device:${DEVICE}:agent:mail:1@lid`);
        const facts = readMemory(key("1@lid")).userFacts;
        expect(facts).toContain("Name: Juan");
        expect(facts).toContain("Humberto is the user's manager");
    });
    it("saves nothing from a group chat and says so", async () => {
        const out = await remember(coach, `device:${DEVICE}:agent:pitch-coach:9@g.us`);
        expect(out).toMatch(/not saved/i);
        expect(readMemory(key("9@g.us")).userFacts).toBe("");
    });
});

describe("compacting a real agent", () => {
    it("works with the agent's whole middleware stack", async () => {
        const model = fakeModel();
        for (let i = 0; i < 6; i++) model.respond(new AIMessage(`a${i}`));
        const agent = coach({ model, checkpointer: new MemorySaver() });
        const thread = `device:${DEVICE}:agent:pitch-coach:2@lid`;
        const config = { configurable: { thread_id: thread } };
        const turn = (i: number) => agent.invoke({ messages: [new HumanMessage(`q${i}`)] }, config);
        for (let i = 0; i < 5; i++) await turn(i);
        const summarizer = { invoke: async () => new AIMessage('{"userFacts":["Name: Juan"],"notes":["n"]}') } as any;
        await compactThread(thread, agent, summarizer);
        await turn(5);
        const state: any = await (agent as any).graph.getState(config);
        expect(state.values.messages.map((m: any) => m.content)).toEqual(["q3", "a3", "q4", "a4", "q5", "a5"]);
        expect(readMemory(key("2@lid")).userFacts).toContain("Name: Juan");
    });
});

describe("clear session", () => {
    it("waits for compaction and leaves no notes behind, keeping user facts", async () => {
        saveExtraction(key("3@lid"), saved);
        const thread = `device:${DEVICE}:agent:pitch-coach:3@lid`;
        let release!: () => void;
        const gate = new Promise<void>((r) => { release = r; });
        // A stand-in conversation that is always due for compaction, held open in the model call.
        const messages = Array.from({ length: 10 }, (_, i) => (i % 2 ? new AIMessage({ content: "a", id: `${i}` }) : new HumanMessage({ content: "q", id: `${i}` })));
        const agent = { graph: { getState: async () => ({ values: { messages } }), updateState: async () => {} } };
        const model = { invoke: async () => { await gate; return new AIMessage('{"userFacts":[],"notes":["late note"]}'); } } as any;
        await runTurn(thread, () => agent, model, async () => "reply");
        const cleared = clearSession(DEVICE, "3@lid");
        await new Promise((r) => setTimeout(r, 20));
        release();
        await cleared;
        expect(readMemory(key("3@lid")).notes).toBe("");
        expect(readMemory(key("3@lid")).userFacts).toContain("Name: Juan");
    });
});
