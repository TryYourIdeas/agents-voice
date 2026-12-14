// lib/compaction/runner.ts
//
// Runs compaction after a reply is ready. Turns and compaction of one thread are queued, so they never
// overlap and the next message in a chat waits for its compaction. A specialist called during a turn
// (delegation) is compacted only when the whole turn is done.

import { AsyncLocalStorage } from "node:async_hooks";
import { RemoveMessage } from "@langchain/core/messages";
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { getStrategy } from "./registry.ts";
import { parseConversation, readMemory, saveExtraction } from "./memory-store.ts";

const TIMEOUT_MS = 10 * 60 * 1000;

export interface CompactOptions {
    root?: string;
    timeoutMs?: number;
}

const queues = new Map<string, Promise<unknown>>();

function enqueue<T>(threadId: string, job: () => Promise<T>): Promise<T> {
    const result = (queues.get(threadId) ?? Promise.resolve()).then(job);
    const tail: Promise<unknown> = result.catch(() => {}).then(() => {
        if (queues.get(threadId) === tail) queues.delete(threadId);
    });
    queues.set(threadId, tail);
    return result;
}

/** Resolves when the thread's queued turns and compaction are done. */
export async function whenIdle(threadId: string): Promise<void> {
    while (queues.has(threadId)) await queues.get(threadId);
}

// The threads used by the current outermost turn.
const turnThreads = new AsyncLocalStorage<Map<string, () => Promise<void>>>();

export function runTurn(
    threadId: string,
    getAgent: () => any,
    model: BaseChatModel,
    turn: () => Promise<string>,
    opts?: CompactOptions
): Promise<string> {
    const outer = turnThreads.getStore();
    const used = outer ?? new Map<string, () => Promise<void>>();
    used.set(threadId, () => compactThread(threadId, getAgent(), model, opts));
    const reply = enqueue(threadId, () => turnThreads.run(used, turn));
    if (outer) return reply;
    return reply.finally(() => {
        for (const [id, compact] of used) void enqueue(id, compact);
    });
}

// Rejects after ms even if the model ignores the abort signal.
function withTimeout<T>(ms: number, job: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const signal = AbortSignal.timeout(ms);
    return Promise.race([
        job(signal),
        new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(signal.reason))),
    ]);
}

/** Saves what matters from the oldest messages, then removes them. Never rejects. */
export async function compactThread(threadId: string, agent: any, model: BaseChatModel, opts: CompactOptions = {}): Promise<void> {
    try {
        const key = parseConversation(threadId);
        const strategy = getStrategy();
        if (!key || !strategy) return;

        const config = { configurable: { thread_id: threadId } };
        const messages = (await agent.graph.getState(config)).values?.messages ?? [];
        const count = strategy.select(messages);
        if (process.env.NUXT_ADD_DEBUG_LOGS === "true") {
            console.log(`[compaction] [debug] ${threadId}: ${messages.length} entries, compacting ${count} with '${strategy.name}'`);
        }
        if (count <= 0) return;

        const old = messages.slice(0, count);
        const saved = readMemory(key, opts.root);
        const extraction = await withTimeout(opts.timeoutMs ?? TIMEOUT_MS, (signal) =>
            strategy.extract({ messages: old, ...saved, model, signal })
        );
        // Saved first: if this throws, the messages stay.
        saveExtraction(key, extraction, opts.root);
        await agent.graph.updateState(config, { messages: old.map((m: any) => new RemoveMessage({ id: m.id })) });
        console.log(
            `[compaction] ${threadId}: removed ${count} entries, saved ${extraction.userFacts.length} facts and ${extraction.notes.length} notes`
        );
    } catch (err: any) {
        console.error(`[compaction] ${threadId} failed, nothing removed; will retry after the next reply: ${err?.message ?? err}`);
    }
}
