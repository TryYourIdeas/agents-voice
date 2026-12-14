import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createKnowledgeBase, type KnowledgeBase } from "./knowledge.ts";
import { addToKnowledge, analyzeForm, type Field } from "./forms.ts";

let dir: string;
let kb: KnowledgeBase;
beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "forms-"));
    kb = createKnowledgeBase(dir);
});
afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
});

const fields: Field[] = [
    { id: "f1", kind: "text", label: "Email" },
    { id: "f2", kind: "radio", label: "Yes" },
    { id: "f3", kind: "radio", label: "No" },
    { id: "f4", kind: "select", label: "Country", options: ["Brazil", "Mexico"] },
];
const page = { url: "https://example.com", title: "T", html: "<form></form>", fields };

/** A model that returns the given replies in order. */
function model(...replies: string[]) {
    const ask = vi.fn(async (_system: string, _user: string) => "");
    for (const reply of replies) ask.mockResolvedValueOnce(reply);
    return ask;
}

const identified = JSON.stringify({
    questions: [
        { question: "Your email?", fieldIds: ["f1"] },
        { question: "Do you have a visa?", fieldIds: ["f2", "f3"] },
        { question: "Country?", fieldIds: ["f4"] },
        { question: "Invented", fieldIds: ["f99"] },
    ],
});

describe("analyzeForm", () => {
    it("returns every identified question unanswered when the database is empty", async () => {
        const ask = model(identified);
        const questions = await analyzeForm(ask, kb, page);

        expect(ask).toHaveBeenCalledTimes(1);
        expect(questions).toEqual([
            { question: "Your email?", kind: "text", fieldIds: ["f1"], options: [], answer: null, source: null },
            { question: "Do you have a visa?", kind: "radio", fieldIds: ["f2", "f3"], options: ["Yes", "No"], answer: null, source: null },
            { question: "Country?", kind: "select", fieldIds: ["f4"], options: ["Brazil", "Mexico"], answer: null, source: null },
        ]);
    });

    it("answers from the files the model picks in the index, keeping only valid options", async () => {
        await kb.add("Email: ana@example.com", "contact", "Contact details");
        const ask = model(
            "<think>hm</think>\n```json\n" + identified + "\n```",
            '{"files": ["contact.md", "../nope.md"]}',
            JSON.stringify({
                answers: [
                    { index: 0, answer: "ana@example.com", source: "contact.md" },
                    { index: 1, answer: "Maybe", source: "contact.md" },
                    { index: 2, answer: "brazil", source: "contact.md" },
                ],
            })
        );
        const questions = await analyzeForm(ask, kb, page);

        expect(ask.mock.calls[2][1]).toContain("Email: ana@example.com");
        expect(questions.map((q) => q.answer)).toEqual([["ana@example.com"], null, ["Brazil"]]);
        expect(questions[0].source).toBe("contact.md");
    });

    it("asks the model again once when its reply is not JSON", async () => {
        const ask = model("no idea", '{"questions": []}');
        expect(await analyzeForm(ask, kb, page)).toEqual([]);
        expect(ask).toHaveBeenCalledTimes(2);
    });

    it("fails when the model never returns JSON", async () => {
        await expect(analyzeForm(model("a", "b"), kb, page)).rejects.toThrow(/model/i);
    });
});

describe("addToKnowledge", () => {
    it("names the file as the model suggests", async () => {
        const ask = model('{"filename": "work-history", "description": "Past jobs"}');
        expect(await addToKnowledge(ask, kb, "# Jobs\nAcme")).toEqual({ path: "work-history.md", description: "Past jobs" });
    });

    it("still saves the text when the model cannot name it", async () => {
        const ask = vi.fn(async () => {
            throw new Error("down");
        });
        expect(await addToKnowledge(ask, kb, "# My Jobs\nAcme")).toEqual({ path: "my-jobs.md", description: "My Jobs" });
        expect(await kb.read("my-jobs.md")).toContain("Acme");
    });
});
