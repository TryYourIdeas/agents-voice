import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { listAvailableAgents, readAgentHeader } from "../named-agents.ts";

const SKILLS = [
    "pitch-structure-templates",
    "pitch-styles-and-hooks",
    "value-proposition-and-differentiation",
    "audience-tailoring-and-call-to-action",
    "delivery-and-common-mistakes",
    "investor-pitch-essentials",
    "investor-qa-and-objections",
];

describe("pitch-coach agent", () => {
    it("is discovered with a description covering both pitch families", () => {
        expect(listAvailableAgents()).toContain("pitch-coach");
        const header = readAgentHeader("pitch-coach")!;
        expect(header.name).toBe("pitch-coach");
        expect(header.description).toMatch(/elevator/i);
        expect(header.description).toMatch(/investor/i);
        expect(header.description).toMatch(/networking/i);
    });

    it("allows exactly the skills that ship with it", () => {
        expect(readAgentHeader("pitch-coach")!.allowedSkills).toEqual(SKILLS);
    });

    it.each(SKILLS)("skill %s exists and its frontmatter name matches", (skill) => {
        const file = `./agents/pitch-coach/skills/${skill}/SKILL.md`;
        expect(existsSync(file)).toBe(true);
        const text = readFileSync(file, "utf-8");
        expect(text).toMatch(new RegExp(`^---\\nname: ${skill}\\n`));
        expect(text).toMatch(/^description: .{40,}/m);
    });

    it("keeps progress in its own file and never invents business facts", () => {
        const { content } = readAgentHeader("pitch-coach")!;
        expect(content).toContain("pitch-coach-progress.md");
        expect(content).toMatch(/Never invent facts/);
    });
});
