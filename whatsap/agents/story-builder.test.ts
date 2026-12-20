import { describe, it, expect } from "vitest";
import { listAvailableAgents, readAgentHeader, consultStoryCoachTool, createConsultStoryCoachTool, STORY_REVIEW_INSTRUCTIONS } from "../named-agents.ts";

describe("story-builder agent", () => {
    it("is discovered and allowed to consult the coach and save files", () => {
        expect(listAvailableAgents()).toContain("story-builder");
        const h = readAgentHeader("story-builder")!;
        expect(h.name).toBe("story-builder");
        expect(h.allowedTools).toEqual(expect.arrayContaining(["consult_story_coach", "save_built_story"]));
    });

    it("cannot run shell or delegate freely", () => {
        const tools = readAgentHeader("story-builder")!.allowedTools!;
        expect(tools).not.toContain("execute_bash");
        expect(tools).not.toContain("delegate_to_agent");
    });

    it("only uses skills that story-coach has", () => {
        const builder = readAgentHeader("story-builder")!.allowedSkills!;
        const coach = readAgentHeader("story-coach")!.allowedSkills!;
        for (const s of builder) expect(coach).toContain(s);
    });

    it("saves only through save_built_story, so the story is tied to the chat", () => {
        const h = readAgentHeader("story-builder")!;
        expect(h.allowedTools).not.toContain("my_write_file");
        expect(h.content).toContain("save_built_story");
        expect(h.content).toMatch(/3 reviews/);
        expect(h.content).toContain("consult_story_coach");
    });

    it("story-coach itself has no consult tool, so it cannot loop", () => {
        expect(readAgentHeader("story-coach")!.allowedTools).not.toContain("consult_story_coach");
    });
});

describe("consult_story_coach", () => {
    it("is named for the agent allowed-tools list", () => {
        expect(consultStoryCoachTool.name).toBe("consult_story_coach");
    });

    it("tells the coach it is a review, not a practice session", () => {
        expect(STORY_REVIEW_INSTRUCTIONS).toMatch(/REVIEW MODE/);
        expect(STORY_REVIEW_INSTRUCTIONS).toMatch(/Do not start a practice session/);
    });

    it("fails readably without a chat context", async () => {
        const out = await consultStoryCoachTool.invoke({ text: "x" }, { configurable: {} });
        expect(out).toMatch(/Could not consult the story-coach/);
    });

    it("runs the coach through the injected runner, one review thread per chat", async () => {
        const calls: any[] = [];
        const tool = createConsultStoryCoachTool(async (...args) => (calls.push(args), "Overall: 7/10"));
        const out = await tool.invoke({ text: "Once.", focus: "new ending" }, { configurable: { thread_id: "device:primary:agent:story-builder:chat-1" } });
        expect(out).toBe("Overall: 7/10");
        expect(calls[0].slice(0, 2)).toEqual(["primary", "story-coach"]);
        expect(calls[0][2]).toContain("REVIEW MODE");
        expect(calls[0][2]).toContain("new ending");
        expect(calls[0][2]).toContain("Once.");
        expect(calls[0][3]).toBe("chat-1:story-review");
    });

    it("turns a runner failure into a readable result", async () => {
        const tool = createConsultStoryCoachTool(async () => { throw new Error("boom"); });
        expect(await tool.invoke({ text: "x" }, { configurable: { thread_id: "device:primary:c" } })).toMatch(/boom/);
    });
});
