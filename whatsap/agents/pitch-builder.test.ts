import { describe, it, expect } from "vitest";
import { listAvailableAgents, readAgentHeader, consultPitchCoachTool, createConsultPitchCoachTool, PITCH_REVIEW_INSTRUCTIONS } from "../named-agents.ts";

describe("pitch-builder agent", () => {
    it("is discovered and allowed to consult the coach and save through code", () => {
        expect(listAvailableAgents()).toContain("pitch-builder");
        const h = readAgentHeader("pitch-builder")!;
        expect(h.name).toBe("pitch-builder");
        expect(h.allowedTools).toEqual(expect.arrayContaining(["consult_pitch_coach", "save_built_pitch"]));
        expect(h.allowedTools).not.toContain("my_write_file");
    });

    it("cannot run shell, delegate freely or consult the wrong coach", () => {
        const tools = readAgentHeader("pitch-builder")!.allowedTools!;
        expect(tools).not.toContain("execute_bash");
        expect(tools).not.toContain("delegate_to_agent");
        expect(tools).not.toContain("consult_story_coach");
    });

    it("only uses skills that pitch-coach has", () => {
        const coach = readAgentHeader("pitch-coach")!.allowedSkills!;
        for (const s of readAgentHeader("pitch-builder")!.allowedSkills!) expect(coach).toContain(s);
    });

    it("saves with save_built_pitch, limits reviews and never invents facts", () => {
        const { content } = readAgentHeader("pitch-builder")!;
        expect(content).toContain("save_built_pitch");
        expect(content).not.toContain("my_write_file");
        expect(content).toMatch(/3 reviews/);
        expect(content).toMatch(/Never invent facts/);
    });

    it("pitch-coach has no consult tool, so it cannot loop", () => {
        expect(readAgentHeader("pitch-coach")!.allowedTools).not.toContain("consult_pitch_coach");
    });
});

describe("consult_pitch_coach", () => {
    it("is named for the allowed-tools list and puts the coach in review mode", () => {
        expect(consultPitchCoachTool.name).toBe("consult_pitch_coach");
        expect(PITCH_REVIEW_INSTRUCTIONS).toMatch(/REVIEW MODE/);
        expect(PITCH_REVIEW_INSTRUCTIONS).toMatch(/Do not start a practice session/);
    });

    it("fails readably without a chat context", async () => {
        expect(await consultPitchCoachTool.invoke({ text: "x" }, { configurable: {} })).toMatch(/Could not consult the pitch-coach/);
    });

    it("runs pitch-coach through the injected runner, one review thread per chat", async () => {
        const calls: any[] = [];
        const tool = createConsultPitchCoachTool(async (...a) => (calls.push(a), "Overall: 6/10"));
        const out = await tool.invoke({ text: "We fix X.", focus: "investors, 2 minutes" }, { configurable: { thread_id: "device:primary:agent:pitch-builder:chat-1" } });
        expect(out).toBe("Overall: 6/10");
        expect(calls[0].slice(0, 2)).toEqual(["primary", "pitch-coach"]);
        expect(calls[0][2]).toContain("investors, 2 minutes");
        expect(calls[0][2]).toContain("We fix X.");
        expect(calls[0][3]).toBe("chat-1:pitch-review");
    });
});
