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

// Local models often wrap the JSON in prose or a code fence, so take the outermost braces.
function parse(reply: string): Extraction {
    const json = JSON.parse(reply.slice(reply.indexOf("{"), reply.lastIndexOf("}") + 1));
    const list = (v: unknown): string[] => {
        if (!Array.isArray(v)) throw new Error("expected a list");
        return v.filter((x): x is string => typeof x === "string").map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean);
    };
    return { userFacts: list(json.userFacts), notes: list(json.notes) };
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
