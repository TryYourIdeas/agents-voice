import { describe, it, expect } from "vitest";
import { parsePracticeCommand, parseGradeScore, extractTold, findPieces, defaultTitle } from "./practice-rules.ts";
import { QUOTE_MARKER } from "./quoted-text.ts";

const words = (n: number, w = "word") => Array(n).fill(w).join(" ");
const grade = "## Story Score\n**Overall: 7/10**\n\n| Dimension | Score |\n| Hook | 6/10 |";

describe("parsePracticeCommand", () => {
    it("parses the four commands however a phone types them", () => {
        expect(parsePracticeCommand("Save the last graded story.")).toEqual({ practiceKind: "story", kind: "save", name: undefined });
        expect(parsePracticeCommand("save last story as The Lost Key")).toEqual({ practiceKind: "story", kind: "save", name: "The Lost Key" });
        expect(parsePracticeCommand("List my stories")).toEqual({ practiceKind: "story", kind: "list" });
        expect(parsePracticeCommand("read the story 2")).toEqual({ practiceKind: "story", kind: "read", ref: "2" });
        expect(parsePracticeCommand('delete story "The Lost Key".')).toEqual({ practiceKind: "story", kind: "delete", ref: "The Lost Key" });
        expect(parsePracticeCommand("delete story")).toEqual({ practiceKind: "story", kind: "delete", ref: "" });
    });
    it("leaves other requests alone", () => {
        for (const r of ["save Family members", "read my email", "list tasks", "write a story about a key"])
            expect(parsePracticeCommand(r)).toBeUndefined();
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

describe("extractTold", () => {
    it("keeps the user's words and drops the quoted block", () => {
        expect(extractTold(words(30) + QUOTE_MARKER + words(80, "q"), "story")).toBe(words(30));
    });
    it("takes the quoted text when the request is short", () => {
        expect(extractTold("grade this" + QUOTE_MARKER + words(40, "q"), "story")).toBe(words(40, "q"));
    });
    it("never takes coach text or short text as a story", () => {
        expect(extractTold("ok" + QUOTE_MARKER + words(40, "q"), "story", { quotedByCoach: true })).toBeUndefined();
        expect(extractTold("ok" + QUOTE_MARKER + grade + " " + words(40), "story")).toBeUndefined();
        expect(extractTold(words(29), "story")).toBeUndefined();
    });
});

describe("findPieces and defaultTitle", () => {
    it("finds by number, exact title, then partial title", () => {
        const s = [{ title: "The Key" }, { title: "The Key Returns" }];
        expect(findPieces(s, "2")).toEqual([s[1]]);
        expect(findPieces(s, "#1")).toEqual([s[0]]);
        expect(findPieces(s, "the key")).toEqual([s[0]]);
        expect(findPieces(s, "key")).toEqual(s);
        for (const r of ["0", "3", "", "moon"]) expect(findPieces(s, r)).toEqual([]);
    });
    it("names a story after its first six words", () => {
        expect(defaultTitle("When I was nine,\nI lost the only key.")).toBe("When I was nine, I lost");
    });
});

describe("review fixes: commands", () => {
    it("is not a command when it runs over several lines", () => {
        expect(parsePracticeCommand("read my story\nWhen I was nine I lost the key. Grade it")).toBeUndefined();
    });
    it("accepts a trailing please", () => {
        expect(parsePracticeCommand("Save the last graded story, please")).toEqual({ practiceKind: "story", kind: "save", name: undefined });
        expect(parsePracticeCommand("list my stories please.")).toEqual({ practiceKind: "story", kind: "list" });
        expect(parsePracticeCommand("delete story 2 please")).toEqual({ practiceKind: "story", kind: "delete", ref: "2" });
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
        expect(parsePracticeCommand(request)).toEqual({ practiceKind: "story", kind: "keep", name, text: story });
    });
    it.each(["save this story", "save this story as The Key"])("has no text in %j", (request) => {
        expect(parsePracticeCommand(request)).toMatchObject({ kind: "keep", text: "" });
    });
    it.each([
        "save this story as a draft in my email",
        "save this story to a file called x",
        "save the story: it was great",
    ])("leaves %j to the agent", (request) => {
        expect(parsePracticeCommand(request)).toBeUndefined();
    });
});

describe("pitch commands", () => {
    const pitch = { practiceKind: "pitch" } as const;
    it.each([
        ["save the last graded pitch as The Elevator", { kind: "save", name: "The Elevator" }],
        ["Save my last pitch.", { kind: "save", name: undefined }],
        ["List my pitches", { kind: "list" }],
        ["list pitches please.", { kind: "list" }],
        ["read the pitch 2", { kind: "read", ref: "2" }],
        ['delete pitch "The Elevator".', { kind: "delete", ref: "The Elevator" }],
        ["delete pitch", { kind: "delete", ref: "" }],
        ["save this pitch as Demo day: We help freelancers invoice.", { kind: "keep", name: "Demo day", text: "We help freelancers invoice." }],
        ["save this pitch", { kind: "keep", name: undefined, text: "" }],
        ["save the following pitch as Demo   this is the story: Hi.", { kind: "keep", name: "Demo", text: "Hi." }],
    ])("parses %j", (request, rest) => {
        expect(parsePracticeCommand(request)).toEqual({ ...pitch, ...rest });
    });
    it.each([
        "save this pitch to a file called x",
        "read the pitch\nI help freelancers invoice faster. Grade it",
        "save this pitch as a draft in my email",
    ])("leaves %j to the agent", (request) => {
        expect(parsePracticeCommand(request)).toBeUndefined();
    });
    it("needs 20 words for a told pitch and 30 for a story", () => {
        expect(extractTold(words(19), "pitch")).toBeUndefined();
        expect(extractTold(words(20), "pitch")).toBe(words(20));
        expect(extractTold(words(20), "story")).toBeUndefined();
    });
});
