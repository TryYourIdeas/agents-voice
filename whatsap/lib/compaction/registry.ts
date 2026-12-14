// lib/compaction/registry.ts
//
// Strategies by name. To add one: implement CompactionStrategy (types.ts), call registerStrategy, and set
// CONVERSATION_COMPACTION_STRATEGY to its name.

import { createExtractNotesStrategy } from "./extract-notes.ts";
import type { CompactionStrategy } from "./types.ts";

const positive = (value: string | undefined, fallback: number): number => {
    const n = Number.parseInt(value ?? "", 10);
    return Number.isFinite(n) && n > 0 ? n : fallback;
};

type Factory = (env: NodeJS.ProcessEnv) => CompactionStrategy;

const strategies = new Map<string, Factory>([
    ["extract-notes", (env) => createExtractNotesStrategy({
        trigger: positive(env.CONVERSATION_COMPACTION_TRIGGER, 10),
        count: positive(env.CONVERSATION_COMPACTION_COUNT, 5),
    })],
]);

export function registerStrategy(name: string, create: Factory): void {
    strategies.set(name, create);
}

/** The configured strategy; undefined when compaction is turned off ("none"). */
export function getStrategy(env: NodeJS.ProcessEnv = process.env): CompactionStrategy | undefined {
    const name = env.CONVERSATION_COMPACTION_STRATEGY?.trim() || "extract-notes";
    if (name === "none") return undefined;
    const create = strategies.get(name);
    if (!create) throw new Error(`Unknown compaction strategy '${name}'. Known: ${[...strategies.keys(), "none"].join(", ")}`);
    return create(env);
}
