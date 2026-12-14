# Conversation Compaction Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** At 10 messages, save what matters from the oldest ones to disk and remove them, after the reply is ready, with pluggable strategies.

**Architecture:** `whatsap/lib/compaction/` holds the strategies, the disk memory, and a runner that serialises turns and compaction per thread. `callAgent`/`callNamedAgent` go through the runner; a middleware adds the saved memory to the system prompt. Messages are removed with `agent.graph.updateState` and `RemoveMessage` (verified to work).

**Tech Stack:** TypeScript run directly by Node 26, LangChain `createAgent`, LangGraph `MemorySaver`, Vitest with `fakeModel`.

**Spec:** `docs/superpowers/specs/2026-12-14-conversation-compaction-design.md`

## Global Constraints

- Branch `feat/conversation-compaction`; push it, do not open the PR. Stage only named files (the tree has unrelated changes).
- Defaults: `CONVERSATION_COMPACTION_STRATEGY=extract-notes` (`none` = off), `CONVERSATION_COMPACTION_TRIGGER=10`, `CONVERSATION_COMPACTION_COUNT=5`.
- Nothing is removed unless its notes are on disk. Memory is append-only; conversation file capped at 8,000 characters, oldest lines dropped; `user-facts.md` is not capped.
- Group chats (chat id ends `@g.us`) never write `user-facts.md`. Scheduled runs (`scheduled:` chat part) and replays are never compacted.
- Tracing logs only when `NUXT_ADD_DEBUG_LOGS === "true"`; failures always logged.
- Tests: `npx vitest run` from `whatsap/`. Imports use `.ts` extensions.

## Review Focus

1. The model wraps its JSON in prose or a code fence, or returns something else: parse the first, remove nothing for the second (Task 1).
2. Old messages carry images (base64): the extraction prompt gets `[image]`, not the data (Task 1).
3. The model call hangs: it is aborted (10 minutes), nothing is removed, the chat is not blocked forever (Task 3).
4. `clear session` while compaction is running: the deleted notes must not come back (Task 4).
5. A turn that throws: the thread is not left locked (Task 3).

---

### Task 1: Strategies

**Files:**
- Create: `whatsap/lib/compaction/types.ts`, `exchanges.ts`, `extract-notes.ts`, `registry.ts`
- Test: `whatsap/lib/compaction/strategies.test.ts`

**Interfaces (Produces):**
```ts
// types.ts
export interface Extraction { userFacts: string[]; notes: string[] }
export interface CompactionStrategy {
    name: string;
    select(messages: BaseMessage[]): number;   // number of leading entries of `messages` to remove; 0 = not yet
    extract(input: { messages: BaseMessage[]; userFacts: string; notes: string; model: BaseChatModel; signal?: AbortSignal }): Promise<Extraction>;
}
// exchanges.ts
export function countMessages(messages: BaseMessage[]): number;
export function selectOldest(messages: BaseMessage[], trigger: number, count: number): number;
// registry.ts
export function registerStrategy(name: string, create: () => CompactionStrategy): void;
export function getStrategy(env?: NodeJS.ProcessEnv): CompactionStrategy | undefined; // undefined for "none"; throws on an unknown name, listing known ones
```

Rules: an exchange is a human message and everything up to the next. It counts 1 for the user plus 1 if the agent said any text in it (several text steps are still one reply; `extractText`, trimmed). Once the total is `>= trigger`, take whole exchanges until their count is `>= count`, never the last exchange.

- [ ] **Step 1: Write the failing tests.** Helper `exchange(i, {tool?: boolean})` builds `HumanMessage("q"+i)`, optionally an AI tool call plus `ToolMessage`, then `AIMessage("a"+i)`.

```ts
it("counts what is said, not tool steps", () => expect(countMessages(exchange(1, { tool: true }))).toBe(2));
it("does nothing below the trigger", () => expect(selectOldest(chat(4), 10, 5)).toBe(0));            // 8 counted
it("takes whole exchanges at the trigger", () => expect(selectOldest(chat(5), 10, 5)).toBe(6));      // 3 exchanges of 2 entries
it("keeps a tool call with its result", () => expect(selectOldest(toolChat(5), 10, 5)).toBe(12));    // 3 exchanges of 4 entries
it("never takes the latest exchange", () => expect(selectOldest(chat(1), 2, 5)).toBe(0));
it("reads JSON wrapped in prose or a fence", async () => { /* reply 'Sure:\n```json\n{"userFacts":["Name: Juan"],"notes":["v1 scored 3/10"]}\n```' → exactly those arrays */ });
it("rejects an unreadable answer", async () => { /* reply "no idea" → await expect(extract(...)).rejects.toThrow() */ });
it("sends [image] instead of image data", async () => { /* HumanMessage with a base64 image block; the captured prompt contains "[image]" and not the base64 string */ });
it("selects a registered strategy by env, and none turns it off", () => { /* custom name resolves; "none" → undefined; "x" → throws /extract-notes/ */ });
```

- [ ] **Step 2:** `npx vitest run lib/compaction` → FAIL (modules missing).
- [ ] **Step 3: Implement.** `extract-notes` sends one prompt: the current facts and notes (do not repeat them), the transcript as `User:`/`Agent:` lines with tool results cut to 500 characters, and the request for `{"userFacts":[],"notes":[]}`. Prompt rules: facts are lasting things about the user and the people they mention; say for each person whether it is the user or someone the user mentions, with their role; never guess the user's name; notes are topics, versions, scores and what is pending. Each item is collapsed to one line.
- [ ] **Step 4:** `npx vitest run lib/compaction` → PASS.
- [ ] **Step 5: Commit** `feat: pluggable conversation compaction strategies`.

### Task 2: Memory on disk

**Files:**
- Create: `whatsap/lib/compaction/memory-store.ts`
- Test: `whatsap/lib/compaction/memory-store.test.ts`

**Interfaces (Produces):**
```ts
export interface ConversationKey { device: string; agent: string; chatId: string }
export function parseConversation(threadId: string): ConversationKey | undefined; // agent "default" or from "agent:<name>:"; undefined for scheduled and foreign ids
export function readMemory(k: ConversationKey, root?: string): { userFacts: string; notes: string };
export function saveExtraction(k: ConversationKey, e: Extraction, root?: string): void;
export function deleteConversationNotes(device: string, chatId: string, agents: string[], root?: string): void;
```

`root` defaults to `devices`. Paths: `<root>/<device>/memory/user-facts.md` and `.../conversations/<agent>-<chat>.md`, chat id with characters outside `[A-Za-z0-9._@-]` replaced by `_`. Lines are `- YYYY-MM-DD: text`; a text already present is skipped. Creating `user-facts.md` also adds its one line to `memory/index.md`. Writes go to a temp file then rename.

- [ ] **Step 1: Write the failing tests** (temp directory as `root`):

```ts
it("parses default, named-agent and scheduled thread ids", ...);   // "device:d:1@lid" → default; "device:d:agent:pitch-coach:1@lid"; "device:d:scheduled:x:1" → undefined
it("appends dated lines and skips duplicates", ...);               // save twice → one line each
it("indexes user-facts.md once", ...);
it("does not write user facts for a group chat", ...);             // chatId "1@g.us": notes saved, user-facts.md absent
it("caps conversation notes at 8000 characters, dropping the oldest", ...);
it("reads what an earlier process saved", ...);                    // vi.resetModules(), re-import, readMemory returns it
it("deletes this chat's notes for the named agents and keeps user facts", ...);
```

- [ ] **Step 2:** run → FAIL. **Step 3:** implement. **Step 4:** run → PASS.
- [ ] **Step 5: Commit** `feat: persistent memory for compacted conversations`.

### Task 3: Runner

**Files:**
- Create: `whatsap/lib/compaction/runner.ts`
- Test: `whatsap/lib/compaction/runner.test.ts`

**Interfaces:**
- Consumes: Task 1 and 2.
- Produces:
```ts
export function runTurn(threadId: string, getAgent: () => any, model: BaseChatModel, turn: () => Promise<string>): Promise<string>;
export function whenIdle(threadId: string): Promise<void>;          // resolves when queued turns and compaction are done
export function compactThread(threadId: string, agent: any, model: BaseChatModel, opts?: { root?: string; timeoutMs?: number }): Promise<void>; // never rejects
```

`runTurn` queues per thread id, so a turn waits for that thread's compaction. An `AsyncLocalStorage` set by the outermost `runTurn` collects the threads used (nested delegations add theirs); when it finishes, each is queued for compaction without being awaited. `compactThread`: `parseConversation` → `getStrategy` → `agent.graph.getState` → `select` → `extract` (`AbortSignal.timeout`, default 600000 ms) → `saveExtraction` → `agent.graph.updateState` with a `RemoveMessage` per selected id, in that order.

- [ ] **Step 1: Write the failing tests** (real `createAgent` + `fakeModel`, temp `root`):

```ts
it("saves notes then removes the oldest exchanges", ...);      // 5 turns → state holds 4 messages, notes file has the note
it("removes nothing when extraction fails", ...);              // 10 messages remain, no files
it("removes nothing when the model hangs past the timeout", ...); // timeoutMs: 20
it("returns the reply before compaction finishes", ...);       // extraction on a manual promise; runTurn already resolved
it("holds the next turn until compaction is done", ...);       // second turn not started until the promise resolves
it("compacts a delegated thread only after the outer turn ends", ...);
it("releases the thread when a turn throws", ...);             // next runTurn resolves
```

- [ ] **Step 2:** run → FAIL. **Step 3:** implement. **Step 4:** run → PASS.
- [ ] **Step 5: Commit** `feat: compact conversations after the reply`.

### Task 4: Wire into the agents, docs

**Files:**
- Create: `whatsap/middleware/conversation-memory-middleware.ts` (+ `.test.ts`), `docs/architecture/adrs/2026-12-14-conversation-compaction.md`
- Modify: `whatsap/agent.ts`, `whatsap/named-agents.ts` (`callNamedAgent`, `clearSession`, middleware lists), `whatsap/middleware/memory-middleware.ts`, `whatsap/env.example`, `docs/changes.md`, `docs/user-guides/{features,config,manual}.md`

**Interfaces:**
- Consumes: `runTurn`, `whenIdle`, `readMemory`, `parseConversation`, `deleteConversationNotes`.
- Produces: `createConversationMemoryMiddleware(root?: string)`, reading `request.runtime.configurable.thread_id` and appending `## About the user` and `## Earlier in this conversation` (each only if non-empty; "newer lines win").

- `callAgent` and `callNamedAgent` wrap their `run…Agent` call: `runTurn(threadId, () => getAgent, model, …)` inside `loggedTurn`.
- Both builders add the middleware only when `!o.replay`.
- `clearSession`: `await whenIdle(thread)` for each thread, then delete checkpoints, then `deleteConversationNotes` for `"default"` and `listAvailableAgents()`.
- Memory instructions gain: when the user says their name or who a person is, add it to `<memoryDir>/user-facts.md` at once, stating whether it is the user or someone they mention; never guess the user's name; in group chats do not write that file. Check the path is the one the file tools resolve (they start in the device folder).

- [ ] **Step 1: Write the failing tests:**

```ts
it("adds saved facts and notes to the system prompt", ...);
it("adds nothing when there is no saved memory", ...);
it("clear session waits for compaction and leaves no notes behind", ...); // start a held compaction, call clearSession, release, assert file absent and user-facts.md present
it("tells agents to save names at once", ...);                            // memory middleware prompt matches /user-facts\.md/ and /never guess/i
```

- [ ] **Step 2:** run → FAIL. **Step 3:** implement and write the docs and ADR (config table from the spec).
- [ ] **Step 4:** `npx vitest run` → all pass.
- [ ] **Step 5: Commit** `feat: wire conversation compaction into the agents`, then `git push -u github feat/conversation-compaction`.
