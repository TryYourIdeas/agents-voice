import { describe, it, expect } from "vitest";
import { parseStoryCommand, parseGradeScore, extractStory, findStories, defaultTitle } from "./story-rules.ts";
import { QUOTE_MARKER } from "./quoted-text.ts";

const words = (n: number, w = "word") => Array(n).fill(w).join(" ");
const grade = "## Story Score\n**Overall: 7/10**\n\n| Dimension | Score |\n| Hook | 6/10 |";

describe("parseStoryCommand", () => {
    it("parses the four commands however a phone types them", () => {
        expect(parseStoryCommand("Save the last graded story.")).toEqual({ kind: "save", name: undefined });
        expect(parseStoryCommand("save last story as The Lost Key")).toEqual({ kind: "save", name: "The Lost Key" });
        expect(parseStoryCommand("List my stories")).toEqual({ kind: "list" });
        expect(parseStoryCommand("read the story 2")).toEqual({ kind: "read", ref: "2" });
        expect(parseStoryCommand('delete story "The Lost Key".')).toEqual({ kind: "delete", ref: "The Lost Key" });
        expect(parseStoryCommand("delete story")).toEqual({ kind: "delete", ref: "" });
    });
    it("leaves other requests alone", () => {
        for (const r of ["save Family members", "read my email", "list tasks", "write a story about a key"])
            expect(parseStoryCommand(r)).toBeUndefined();
    });
});

describe("parseGradeScore", () => {
    it("recognises a grade despite format drift", () => {
        expect(parseGradeScore(grade)).toBe("7");
        expect(parseGradeScore("**Overall:** 7.5/10\n| **Hook** | 6/10 |")).toBe("7.5");
    });
    it("is not a grade without both the overall line and the Hook row", () => {
        expect(parseGradeScore("You got Overall: 7/10 because the hook was slow.")).toBeUndefined();
        expect(parseGradeScore("| Hook | 6/10 |")).toBeUndefined();
    });
});

describe("extractStory", () => {
    it("keeps the user's words and drops the quoted block", () => {
        expect(extractStory(words(30) + QUOTE_MARKER + words(80, "q"))).toBe(words(30));
    });
    it("takes the quoted text when the request is short", () => {
        expect(extractStory("grade this" + QUOTE_MARKER + words(40, "q"))).toBe(words(40, "q"));
    });
    it("never takes coach text or short text as a story", () => {
        expect(extractStory("ok" + QUOTE_MARKER + words(40, "q"), { quotedByCoach: true })).toBeUndefined();
        expect(extractStory("ok" + QUOTE_MARKER + grade + " " + words(40))).toBeUndefined();
        expect(extractStory(words(29))).toBeUndefined();
    });
});

describe("findStories and defaultTitle", () => {
    it("finds by number, exact title, then partial title", () => {
        const s = [{ title: "The Key" }, { title: "The Key Returns" }];
        expect(findStories(s, "2")).toEqual([s[1]]);
        expect(findStories(s, "#1")).toEqual([s[0]]);
        expect(findStories(s, "the key")).toEqual([s[0]]);
        expect(findStories(s, "key")).toEqual(s);
        for (const r of ["0", "3", "", "moon"]) expect(findStories(s, r)).toEqual([]);
    });
    it("names a story after its first six words", () => {
        expect(defaultTitle("When I was nine,\nI lost the only key.")).toBe("When I was nine, I lost");
    });
});

describe("review fixes: commands", () => {
    it("is not a command when it runs over several lines", () => {
        expect(parseStoryCommand("read my story\nWhen I was nine I lost the key. Grade it")).toBeUndefined();
    });
    it("accepts a trailing please", () => {
        expect(parseStoryCommand("Save the last graded story, please")).toEqual({ kind: "save", name: undefined });
        expect(parseStoryCommand("list my stories please.")).toEqual({ kind: "list" });
        expect(parseStoryCommand("delete story 2 please")).toEqual({ kind: "delete", ref: "2" });
    });
});

describe("review fixes: grades", () => {
    it.each(["| 1. Hook | 6/10 |", "| Hook 🎣 | 6/10 |", "| **1. Hook** | 6/10 |"])("accepts the Hook row %s", (row) => {
        expect(parseGradeScore(`**Overall: 7/10**\n${row}`)).toBe("7");
    });
    it("reads a bolded number", () => {
        expect(parseGradeScore("**Overall Score:** **7**/10\n| Hook | 6/10 |")).toBe("7");
    });
    it.each([
        ["**Overall: 8/10** (up from 6/10)", "8"],
        ["Overall, your hook (5/10) is weak.\n**Overall: 7/10**", "7"],
        ["**Overall: 6/10 → 8/10**", "8"],
    ])("takes the current overall score from %s", (text, score) => {
        expect(parseGradeScore(`${text}\n| Hook | 6/10 |`)).toBe(score);
    });
});

describe("save this story (no grade needed)", () => {
    it.each([
        ["save this story as The Key: I lost it.", "The Key", "I lost it."],
        ["save the following story as 60-second-change-mind    this is the story: One day: \"stop\".", "60-second-change-mind", "One day: \"stop\"."],
        ['Save this story as "The Key"\nLine one.\n\nLine two, please', "The Key", "Line one.\n\nLine two, please"],
        ["save my story: I lost it.", undefined, "I lost it."],
    ])("takes name and text from %j", (request, name, story) => {
        expect(parseStoryCommand(request)).toEqual({ kind: "keep", name, story });
    });
    it.each(["save this story", "save this story as The Key"])("has no text in %j", (request) => {
        expect(parseStoryCommand(request)).toMatchObject({ kind: "keep", story: "" });
    });
    it.each([
        "save this story as a draft in my email",
        "save this story to a file called x",
        "save the story: it was great",
    ])("leaves %j to the agent", (request) => {
        expect(parseStoryCommand(request)).toBeUndefined();
    });
});
