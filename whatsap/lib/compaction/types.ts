// lib/compaction/types.ts
//
// The plug-in contract for conversation compaction. A strategy only decides when to compact and what to keep;
// the runner (runner.ts) saves the result and removes the messages, so a strategy cannot lose data by mistake.

import type { BaseMessage } from "@langchain/core/messages";
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";

export interface Extraction {
    userFacts: string[];
    notes: string[];
}

export interface CompactionStrategy {
    name: string;
    /** Number of leading entries of `messages` to remove; 0 = not yet. */
    select(messages: BaseMessage[]): number;
    /** What to keep from them. Does not touch the conversation or the disk. */
    extract(input: {
        messages: BaseMessage[];
        userFacts: string;
        notes: string;
        model: BaseChatModel;
        signal?: AbortSignal;
    }): Promise<Extraction>;
}
