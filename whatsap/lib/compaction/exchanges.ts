// lib/compaction/exchanges.ts
//
// A "message" is something the user or the agent says. An exchange is a user message and everything up to the
// next one (tool calls, tool results, the reply), and is the smallest piece that can be removed.

import type { BaseMessage } from "@langchain/core/messages";
import { extractText } from "../../util.ts";

function exchanges(messages: BaseMessage[]): BaseMessage[][] {
    const out: BaseMessage[][] = [];
    for (const m of messages) {
        if (m.getType() === "human" || out.length === 0) out.push([]);
        out[out.length - 1].push(m);
    }
    return out;
}

// 1 for the user, plus 1 if the agent said anything (several text steps are still one reply).
const said = (exchange: BaseMessage[]): number =>
    (exchange.some((m) => m.getType() === "human") ? 1 : 0) +
    (exchange.some((m) => m.getType() === "ai" && extractText(m.content as any).trim()) ? 1 : 0);

export function countMessages(messages: BaseMessage[]): number {
    return exchanges(messages).reduce((n, e) => n + said(e), 0);
}

/** Entries to remove from the start: whole exchanges worth at least `count`, never the latest one. */
export function selectOldest(messages: BaseMessage[], trigger: number, count: number): number {
    if (countMessages(messages) < trigger) return 0;
    let entries = 0;
    let counted = 0;
    for (const e of exchanges(messages).slice(0, -1)) {
        if (counted >= count) break;
        entries += e.length;
        counted += said(e);
    }
    return entries;
}
