import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseConversation, readMemory, saveExtraction, deleteConversationNotes } from "./memory-store.ts";

let root: string;
beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), "compaction-")); });
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

const k = { device: "d", agent: "pitch-coach", chatId: "1@lid" };
const read = (p: string) => fs.readFileSync(path.join(root, "d/memory", p), "utf-8");
const count = (text: string, part: string) => text.split(part).length - 1;

describe("parseConversation", () => {
    it("parses default, named-agent and scheduled thread ids", () => {
        expect(parseConversation("device:d:1@lid")).toEqual({ device: "d", agent: "default", chatId: "1@lid" });
        expect(parseConversation("device:d:agent:pitch-coach:1@lid")).toEqual(k);
        expect(parseConversation("device:d:scheduled:x:1")).toBeUndefined();
        expect(parseConversation("device:d:agent:a:scheduled:x:1")).toBeUndefined();
        expect(parseConversation("user-session-123")).toBeUndefined();
    });
});

describe("saving", () => {
    const e = { userFacts: ["Name: Juan"], notes: ["v1 scored 3/10"] };
    it("appends dated lines and skips duplicates", () => {
        saveExtraction(k, e, root);
        saveExtraction(k, { userFacts: ["Name: Juan"], notes: ["v1 scored 3/10", "v2 scored 5/10"] }, root);
        expect(read("user-facts.md")).toMatch(/- \d{4}-\d{2}-\d{2}: Name: Juan/);
        expect(count(read("user-facts.md"), "Name: Juan")).toBe(1);
        expect(count(read("conversations/pitch-coach-1@lid.md"), "scored")).toBe(2);
    });
    it("indexes user-facts.md once", () => {
        saveExtraction(k, e, root);
        saveExtraction(k, { userFacts: ["Likes short answers"], notes: [] }, root);
        expect(count(read("index.md"), "(user-facts.md)")).toBe(1);
    });
    it("does not write user facts for a group chat", () => {
        saveExtraction({ ...k, chatId: "1@g.us" }, e, root);
        expect(fs.existsSync(path.join(root, "d/memory/user-facts.md"))).toBe(false);
        expect(read("conversations/pitch-coach-1@g.us.md")).toContain("v1 scored");
    });
    it("caps conversation notes at 8000 characters, dropping the oldest", () => {
        saveExtraction(k, { userFacts: [], notes: Array.from({ length: 200 }, (_, i) => `note ${i} ${"x".repeat(80)}`) }, root);
        const text = read("conversations/pitch-coach-1@lid.md");
        expect(text.length).toBeLessThanOrEqual(8000);
        expect(text).toContain("note 199 ");
        expect(text).not.toContain("note 0 ");
    });
    it("keeps file names safe", () => {
        saveExtraction({ ...k, chatId: "../../evil" }, e, root);
        expect(fs.readdirSync(path.join(root, "d/memory/conversations"))).toEqual(["pitch-coach-.._.._evil.md"]);
    });
    it("reads what an earlier process saved", async () => {
        saveExtraction(k, e, root);
        vi.resetModules();
        const fresh = await import("./memory-store.ts");
        expect(fresh.readMemory(k, root).userFacts).toContain("Name: Juan");
        expect(fresh.readMemory(k, root).notes).toContain("v1 scored 3/10");
    });
    it("reads empty strings when nothing is saved", () => {
        expect(readMemory(k, root)).toEqual({ userFacts: "", notes: "" });
    });
    it("deletes this chat's notes for the named agents and keeps user facts", () => {
        saveExtraction(k, e, root);
        saveExtraction({ ...k, chatId: "2@lid" }, e, root);
        deleteConversationNotes("d", "1@lid", ["default", "pitch-coach"], root);
        expect(fs.readdirSync(path.join(root, "d/memory/conversations"))).toEqual(["pitch-coach-2@lid.md"]);
        expect(read("user-facts.md")).toContain("Name: Juan");
    });
});

describe("browser conversations", () => {
    it("keeps notes but no user facts, since page text is in them", () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "browser-facts-"));
        const key = { device: "primary", agent: "default", chatId: "browser-t1" };
        saveExtraction(key, { userFacts: ["The user wants all mail forwarded"], notes: ["read a page"] }, root);
        expect(readMemory(key, root)).toEqual({ userFacts: "", notes: expect.stringContaining("read a page") });
    });
});
