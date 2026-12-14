// lib/compaction/extract-notes.ts
//
// The default strategy: one model call that lists the new facts about the user and the new notes about the
// conversation found in the messages being removed.

import type { BaseMessage } from "@langchain/core/messages";
import { extractText } from "../../util.ts";
import { selectOldest } from "./exchanges.ts";
import type { CompactionStrategy, Extraction } from "./types.ts";

const TOOL_RESULT_CHARS = 500;

function line(m: BaseMessage): string {
    const content = m.content as any;
    const images = Array.isArray(content) ? content.filter((b: any) => String(b.type).startsWith("image")).length : 0;
    const text = [extractText(content), ...Array(images).fill("[image]")].join(" ").trim();
    if (!text) return "";
    if (m.getType() === "human") return `User: ${text}`;
    if (m.getType() === "tool") return `Tool result: ${text.slice(0, TOOL_RESULT_CHARS)}`;
    return `Agent: ${text}`;
}

function prompt(messages: BaseMessage[], userFacts: string, notes: string): string {
    return [
        "The oldest messages of a conversation are about to be deleted. List what must be remembered from them.",
        "",
        "Answer with JSON only:",
        '{"userFacts": ["..."], "notes": ["..."]}',
        "",
        "- userFacts: lasting things about the user and the people they mention (name, preferences, work, goals).",
        "  For each person say whether it is the user or someone the user mentions, with their role, e.g.",
        '  "Ana is the user\'s manager". A name that appears in a story is not the user\'s name unless the user says so.',
        "  Never guess the user's name.",
        "- notes: what happened in this conversation: topics, versions, scores, decisions and what is pending.",
        "- One short sentence per item. Do not repeat what is already saved. Use empty lists if there is nothing new.",
        "",
        `Already saved about the user:\n${userFacts || "(nothing)"}`,
        "",
        `Already saved about this conversation:\n${notes || "(nothing)"}`,
        "",
        `Messages to be deleted:\n${messages.map(line).filter(Boolean).join("\n")}`,
    ].join("\n");
}

// An item may come back as an object ({"fact": "..."}): use its values. Anything that cannot be turned into
// text fails the whole answer, because the messages are removed once it is accepted.
function item(v: unknown): string {
    const values = v && typeof v === "object" ? Object.values(v) : [v];
    const text = values.filter((x) => typeof x === "string" || typeof x === "number").join("; ").replace(/\s+/g, " ").trim();
    if (!text) throw new Error("unreadable item in the answer");
    return text;
}

// The {...} blocks of a reply, outermost ones only.
function braceBlocks(text: string): string[] {
    const blocks: string[] = [];
    let depth = 0;
    let start = 0;
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (quoted) {
            if (c === "\\") i++;
            else if (c === '"') quoted = false;
        } else if (c === '"') quoted = depth > 0;
        else if (c === "{" && depth++ === 0) start = i;
        else if (c === "}" && depth > 0 && --depth === 0) blocks.push(text.slice(start, i + 1));
    }
    return blocks;
}

// Local models wrap the JSON in prose, thinking or a code fence, sometimes with other braces around it.
function parse(reply: string): Extraction {
    for (const block of braceBlocks(reply.replace(/<think>[\s\S]*?<\/think>/g, ""))) {
        let json: any;
        try {
            json = JSON.parse(block);
        } catch {
            continue;
        }
        if (Array.isArray(json.userFacts) && Array.isArray(json.notes)) {
            return { userFacts: json.userFacts.map(item), notes: json.notes.map(item) };
        }
    }
    throw new Error("no readable answer from the model");
}

export function createExtractNotesStrategy({ trigger = 10, count = 5 } = {}): CompactionStrategy {
    return {
        name: "extract-notes",
        select: (messages) => selectOldest(messages, trigger, count),
        async extract({ messages, userFacts, notes, model, signal }) {
            const reply = await model.invoke(prompt(messages, userFacts, notes), { signal });
            return parse(extractText(reply.content as any));
        },
    };
}
