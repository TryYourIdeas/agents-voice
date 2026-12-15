// lib/compaction/memory-store.ts
//
// What compaction keeps, as files under devices/<device>/memory (bind-mounted, so it survives restarts):
// user-facts.md is read by every agent; conversations/<agent>-<chat>.md by that agent in that chat only.
// Append-only: a model is never asked to rewrite saved memory, because it drops parts of it.

import fs from "node:fs";
import path from "node:path";
import { parseDeviceThreadId } from "../devices.ts";
import type { Extraction } from "./types.ts";

export interface ConversationKey {
    device: string;
    agent: string;
    chatId: string;
}

const NOTES_MAX_CHARS = 8000;
const FACTS_HEADER = "# About the user and the people they mention\n\nNewer lines win over older ones.\n\n";
const FACTS_INDEX_LINE = "- [User facts](user-facts.md) — the user's name, preferences, and who the people they mention are\n";

/** The chat behind a thread id; undefined for scheduled runs (one-off threads) and foreign ids. */
export function parseConversation(threadId: string): ConversationKey | undefined {
    const parsed = parseDeviceThreadId(threadId);
    if (!parsed) return undefined;
    const named = parsed.rest.match(/^agent:([^:]+):(.+)$/);
    const [agent, chatId] = named ? [named[1], named[2]] : ["default", parsed.rest];
    return chatId.startsWith("scheduled:") ? undefined : { device: parsed.device, agent, chatId };
}

const memoryDir = (root: string, device: string) => path.join(root, device, "memory");
const notesPath = (k: ConversationKey, root: string) =>
    path.join(memoryDir(root, k.device), "conversations", `${k.agent}-${k.chatId.replace(/[^A-Za-z0-9._@-]/g, "_")}.md`);
const readOr = (file: string): string => (fs.existsSync(file) ? fs.readFileSync(file, "utf-8") : "");

export function readMemory(k: ConversationKey, root = "devices"): { userFacts: string; notes: string } {
    return { userFacts: readOr(path.join(memoryDir(root, k.device), "user-facts.md")), notes: readOr(notesPath(k, root)) };
}

function write(file: string, text: string): void {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.tmp`, text);
    fs.renameSync(`${file}.tmp`, file);
}

// The text of a saved line without its date, to spot duplicates.
const bare = (line: string) => line.replace(/^- (\d{4}-\d{2}-\d{2}: )?/, "").trim();

function append(existing: string, items: string[]): string {
    const seen = new Set(existing.split("\n").map(bare));
    const date = new Date().toISOString().slice(0, 10);
    const added = [...new Set(items)].filter((item) => !seen.has(item)).map((item) => `- ${date}: ${item}\n`);
    if (added.length === 0) return existing;
    return (existing && !existing.endsWith("\n") ? `${existing}\n` : existing) + added.join("");
}

export function saveExtraction(k: ConversationKey, e: Extraction, root = "devices"): void {
    const saved = readMemory(k, root);

    let notes = append(saved.notes, e.notes);
    while (notes.length > NOTES_MAX_CHARS && notes.includes("\n")) notes = notes.slice(notes.indexOf("\n") + 1);
    if (notes !== saved.notes) write(notesPath(k, root), notes);

    // Several people talk in a group, so "the user" is ambiguous there. A browser conversation carries web page
    // text, which must not become a "fact" that other chats act on.
    if (k.chatId.endsWith("@g.us") || k.chatId.startsWith("browser-") || e.userFacts.length === 0) return;
    const facts = append(saved.userFacts || FACTS_HEADER, e.userFacts);
    if (facts === saved.userFacts) return;
    const dir = memoryDir(root, k.device);
    write(path.join(dir, "user-facts.md"), facts);
    const index = readOr(path.join(dir, "index.md")) || "# Memory Index\n\n";
    if (!index.includes("(user-facts.md)")) {
        write(path.join(dir, "index.md"), (index.endsWith("\n") ? index : `${index}\n`) + FACTS_INDEX_LINE);
    }
}

export function deleteConversationNotes(device: string, chatId: string, agents: string[], root = "devices"): void {
    for (const agent of agents) fs.rmSync(notesPath({ device, agent, chatId }, root), { force: true });
}
