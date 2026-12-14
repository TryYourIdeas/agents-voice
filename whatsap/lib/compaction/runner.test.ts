import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createAgent, createMiddleware, fakeModel } from "langchain";
import { AIMessage, HumanMessage } from "@langchain/core/messages";
import { MemorySaver } from "@langchain/langgraph";
import { runTurn, whenIdle, compactThread } from "./runner.ts";

let root: string;
beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), "compaction-")); });
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

const NOTE = '{"userFacts":[],"notes":["kept note"]}';
const summarizer = (invoke: () => Promise<unknown> = async () => new AIMessage(NOTE)) => ({ invoke }) as any;
const held = () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    return { gate, release };
};

// A real agent with middleware around the model and the run, like the app's agents.
function newAgent() {
    const model = fakeModel();
    for (let i = 0; i < 20; i++) model.respond(new AIMessage(`a${i}`));
    const mw = createMiddleware({ name: "m", beforeModel: () => undefined, wrapModelCall: (r, h) => h(r) });
    return createAgent({ model, tools: [], middleware: [mw], checkpointer: new MemorySaver() });
}
const cfg = (thread: string) => ({ configurable: { thread_id: thread } });
const say = (agent: any, thread: string, text: string) => agent.invoke({ messages: [new HumanMessage(text)] }, cfg(thread));
const messages = async (agent: any, thread: string) => (await agent.graph.getState(cfg(thread))).values.messages as any[];
async function chatOf(n: number, thread: string) {
    const agent = newAgent();
    for (let i = 0; i < n; i++) await say(agent, thread, `q${i}`);
    return agent;
}
const notes = (name: string) => path.join(root, "d/memory/conversations", name);

describe("compactThread", () => {
    it("saves notes then removes the oldest exchanges, and the chat carries on", async () => {
        const t = "device:d:one";
        const agent = await chatOf(5, t);
        await compactThread(t, agent, summarizer(), { root });
        expect((await messages(agent, t)).map((m) => m.content)).toEqual(["q3", "a3", "q4", "a4"]);
        expect(fs.readFileSync(notes("default-one.md"), "utf-8")).toContain("kept note");
        await say(agent, t, "q5");
        expect((await messages(agent, t)).length).toBe(6);
    });
    it("removes nothing when extraction fails", async () => {
        const t = "device:d:fail";
        const agent = await chatOf(5, t);
        await compactThread(t, agent, summarizer(async () => new AIMessage("no idea")), { root });
        expect((await messages(agent, t)).length).toBe(10);
        expect(fs.existsSync(path.join(root, "d"))).toBe(false);
    });
    it("removes nothing when the model hangs past the timeout", async () => {
        const t = "device:d:hang";
        const agent = await chatOf(5, t);
        await compactThread(t, agent, summarizer(() => new Promise(() => {})), { root, timeoutMs: 20 });
        expect((await messages(agent, t)).length).toBe(10);
    });
    it("leaves scheduled runs alone", async () => {
        const t = "device:d:scheduled:x:1";
        const agent = await chatOf(5, t);
        await compactThread(t, agent, summarizer(), { root });
        expect((await messages(agent, t)).length).toBe(10);
    });
});

describe("runTurn", () => {
    const run = (thread: string, agent: any, model: any, turn: () => Promise<string>) =>
        runTurn(thread, () => agent, model, turn, { root });

    it("returns the reply before compaction finishes, and holds the next turn until then", async () => {
        const t = "device:d:slow";
        const agent = await chatOf(4, t);
        const { gate, release } = held();
        const model = summarizer(async () => { await gate; return new AIMessage(NOTE); });
        const reply = await run(t, agent, model, async () => { await say(agent, t, "q4"); return "reply"; });
        expect(reply).toBe("reply");
        expect(fs.existsSync(notes("default-slow.md"))).toBe(false);
        let started = false;
        const next = run(t, agent, model, async () => { started = true; return "next"; });
        await new Promise((r) => setTimeout(r, 20));
        expect(started).toBe(false);
        release();
        expect(await next).toBe("next");
        await whenIdle(t);
        expect((await messages(agent, t)).length).toBe(4);
    });
    it("compacts a delegated thread only after the outer turn ends", async () => {
        const outer = "device:d:x";
        const child = "device:d:agent:helper:x";
        const agent = await chatOf(5, child);
        let duringOuter: number | undefined;
        await run(outer, newAgent(), summarizer(), async () => {
            await run(child, agent, summarizer(), async () => "child");
            await new Promise((r) => setTimeout(r, 20));
            duringOuter = (await messages(agent, child)).length;
            return "outer";
        });
        await whenIdle(child);
        expect(duringOuter).toBe(10);
        expect((await messages(agent, child)).length).toBe(4);
    });
    it("releases the thread when a turn throws", async () => {
        const t = "device:d:boom";
        const agent = newAgent();
        await expect(run(t, agent, summarizer(), async () => { throw new Error("boom"); })).rejects.toThrow("boom");
        expect(await run(t, agent, summarizer(), async () => "ok")).toBe("ok");
    });
});

describe("an agent that cannot be built", () => {
    it("fails the turn without leaving an unhandled rejection behind", async () => {
        const t = "device:d:ghost";
        const unhandled: unknown[] = [];
        const onUnhandled = (e: unknown) => unhandled.push(e);
        process.on("unhandledRejection", onUnhandled);
        const broken = () => { throw new Error("Agent not found"); };
        await expect(runTurn(t, broken, summarizer(), async () => broken(), { root })).rejects.toThrow("Agent not found");
        await whenIdle(t);
        await new Promise((r) => setTimeout(r, 20));
        process.off("unhandledRejection", onUnhandled);
        expect(unhandled).toEqual([]);
    });
});
