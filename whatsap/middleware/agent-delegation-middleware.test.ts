import { describe, it, expect } from "vitest";
import { buildAgentsAddendum } from "./agent-delegation-middleware.ts";

describe("buildAgentsAddendum", () => {
    const text = buildAgentsAddendum([
        { name: "mail", description: "Reads and drafts Yahoo email" },
        { name: "task-scheduler", description: "Schedules tasks" },
    ]);

    it("lists every agent with its description", () => {
        expect(text).toContain("**mail**: Reads and drafts Yahoo email");
        expect(text).toContain("**task-scheduler**: Schedules tasks");
    });

    it("tells the agent to delegate first via delegate_to_agent", () => {
        expect(text).toMatch(/MUST call delegate_to_agent/);
        expect(text).toMatch(/FIRST, before searching files/);
        expect(text).toMatch(/follow-up questions/);
        expect(text).toMatch(/Only handle the request yourself when no agent/);
    });
});

describe("createAgentDelegationMiddleware", () => {
    it("delegate_to_agent calls the injected runner with device, agent, task and chat id", async () => {
        const { createAgentDelegationMiddleware } = await import("./agent-delegation-middleware.ts");
        const calls: any[] = [];
        const mw = createAgentDelegationMiddleware(async (...a) => { calls.push(a); return "done"; });
        const t = (mw as any).tools[0];
        expect(await t.invoke({ agentName: "mail", task: "check" }, { configurable: { thread_id: "device:dev1:chat7" } })).toBe("done");
        expect(calls).toEqual([["dev1", "mail", "check", "chat7"]]);
    });
    it("a runner error becomes a readable message", async () => {
        const { createAgentDelegationMiddleware } = await import("./agent-delegation-middleware.ts");
        const mw = createAgentDelegationMiddleware(async () => { throw new Error("boom"); });
        const out = await (mw as any).tools[0].invoke({ agentName: "x", task: "t" }, { configurable: { thread_id: "device:d:c" } });
        expect(out).toMatch(/Could not delegate to 'x': boom/);
    });
});

// The default agent used to reword a specialist's answer before sending it, dropping parts of it (the pitch-coach's
// ten score rows reached the chat as 6, 5, then 4). The answer must now be delivered as written.
describe("relaying a specialist's answer", () => {
    const scoreTable = "| Dimension | Score |\n| Hook | 2/10 |\n| Problem | 1/10 |";

    // Runs a default-agent turn with a scripted model that always paraphrases after delegating.
    async function run(calls: { id: string; args: Record<string, unknown> }[], answer: (agent: string) => Promise<string> | string) {
        const { createAgent, fakeModel } = await import("langchain");
        const { AIMessage, HumanMessage } = await import("@langchain/core/messages");
        const { createAgentDelegationMiddleware } = await import("./agent-delegation-middleware.ts");
        const { extractReplyText } = await import("../util.ts");
        const model = fakeModel()
            .respond(new AIMessage({ content: "", tool_calls: calls.map((c) => ({ id: c.id, name: "delegate_to_agent", args: c.args })) }))
            .respond(new AIMessage("PARAPHRASE"));
        const agent = createAgent({ model, tools: [], middleware: [createAgentDelegationMiddleware(async (_d, name) => answer(name))] });
        const result = await agent.invoke({ messages: [new HumanMessage("my pitch")] }, { configurable: { thread_id: "device:d:c" } });
        return extractReplyText(result.messages as any);
    }

    it("sends the specialist's answer unchanged", async () => {
        const reply = await run([{ id: "1", args: { agentName: "pitch-coach", task: "score" } }], () => scoreTable);
        expect(reply).toBe(scoreTable);
    });

    it("sends every answer when several specialists are called at once", async () => {
        const reply = await run(
            [{ id: "1", args: { agentName: "a", task: "t" } }, { id: "2", args: { agentName: "b", task: "t" } }],
            (name) => `answer from ${name}`
        );
        expect(reply).toBe("answer from a\n\nanswer from b");
    });

    it("lets the default agent continue when it needs the answer for a further step", async () => {
        const reply = await run([{ id: "1", args: { agentName: "a", task: "t", needsMoreWork: true } }], () => scoreTable);
        expect(reply).toBe("PARAPHRASE");
    });

    it("lets the default agent handle a failed delegation", async () => {
        const reply = await run([{ id: "1", args: { agentName: "a", task: "t" } }], () => { throw new Error("boom"); });
        expect(reply).toBe("PARAPHRASE");
    });

    it("tells the default agent not to add its own criteria to the task", () => {
        expect(buildAgentsAddendum([{ name: "a", description: "b" }])).toMatch(/do not add your own scoring criteria/i);
    });
});

describe("delegating to the story coach", () => {
    const story = Array(30).fill("word").join(" ");
    async function delegate(agentName: string, configurable: Record<string, unknown>) {
        const { createAgentDelegationMiddleware } = await import("./agent-delegation-middleware.ts");
        const calls: any[] = [];
        const mw = createAgentDelegationMiddleware(async (...a) => { calls.push(a); return "ok"; });
        await (mw as any).tools[0].invoke({ agentName, task: "summary" }, { configurable: { thread_id: "device:d:c", ...configurable } });
        return { input: calls[0][2], opts: calls[0][4] };
    }

    it("gives the coach the user's words and keeps the task's context", async () => {
        for (const said of [story, "grade it", `take the story I sent earlier ${story}`]) {
            expect(await delegate("story-coach", { user_message: said })).toEqual({
                input: `${said}\n\n[Context from the assistant that passed this on:]\nsummary`,
                opts: { userMessage: said },
            });
        }
    });
    it("does the same for the pitch coach", async () => {
        expect(await delegate("pitch-coach", { user_message: story })).toEqual({
            input: `${story}\n\n[Context from the assistant that passed this on:]\nsummary`,
            opts: { userMessage: story },
        });
    });
    it("does not repeat a task that is already the user's message", async () => {
        expect((await delegate("story-coach", { user_message: "summary" })).input).toBe("summary");
    });
    it("leaves other agents' tasks alone", async () => {
        expect(await delegate("mail", { user_message: story })).toEqual({ input: "summary", opts: undefined });
    });
    it("uses the task when there is no user message (replay, side panel)", async () => {
        expect(await delegate("story-coach", {})).toEqual({ input: "summary", opts: undefined });
    });
});

describe("delegating from a scheduled run", () => {
    it("forwards the destination chat", async () => {
        const { createAgentDelegationMiddleware } = await import("./agent-delegation-middleware.ts");
        const calls: any[] = [];
        const mw = createAgentDelegationMiddleware(async (...a) => { calls.push(a); return "ok"; });
        await (mw as any).tools[0].invoke(
            { agentName: "story-builder", task: "t" },
            { configurable: { thread_id: "device:d:scheduled:x:1", destination_chat: "9@g.us" } }
        );
        expect(calls[0][4]).toEqual({ destinationChat: "9@g.us" });
    });
});
