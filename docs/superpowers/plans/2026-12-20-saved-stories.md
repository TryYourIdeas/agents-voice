# Saved Stories Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Save, list, read and delete the stories the story coach has graded, from the WhatsApp chat.

**Architecture:** Pure rules in `lib/story-rules.ts`, one file adapter in `lib/story-store.ts`. A told story is captured by code after a `story-coach` turn; the story-builder saves through a new tool. Commands are answered in code before any agent.

**Tech Stack:** TypeScript on Node 26 (no build step, `.ts` import extensions), LangChain tools, Zod, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-20-saved-stories-design.md`

## Global Constraints

- All paths below are under `whatsap/` unless they start with `docs/`. Run tests from `whatsap/`: `pnpm vitest run <file>`. Baseline: 59 files, 423 tests pass.
- Branch `feat/saved-stories`, created from `docs/saved-stories-design`. Commit messages `feat:` / `docs:`, ending `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Commands (case-insensitive; `the`, `my`, `graded` optional): `save the last graded story [as <name>]`, `list stories`, `read the story <name or number>`, `delete story <name or number>`.
- A story is at least 30 words. A grade needs an `Overall: N/10` line **and** a `Hook` score row.
- A told story is stored in the user's exact words.
- Storage: `devices/<device>/stories/<chat>/<slug>-YYYY-MM-DD.md` and `last-graded.json`. Saving never overwrites.
- Domain names: `gradedStory`, `lastGraded`, `savedStory`. No `Manager`/`Helper`/`Data` names.

## Review Focus

- The coach model drifts in format (`**Overall:** 7/10`, `| **Hook** | 7/10 |`): still a grade. (Task 1)
- A phone capitalises and punctuates (`Save the last graded story.`): still a command. (Task 1)
- Two chats on one device: neither sees, reads or deletes the other's stories. (Task 2)
- A name with quotes, colons, emoji or non-Latin letters: saves, lists and reads back intact. (Task 2)
- `delete story 0`, a number past the end, or an ambiguous name: nothing is deleted. (Task 3)

---

### Task 1: Story rules (pure)

**Files:** Create `lib/story-rules.ts`, `lib/story-rules.test.ts`. Modify `lib/quoted-text.ts`.

**Interfaces — Produces:**
```ts
export type StoryCommand =
  | { kind: "save"; name?: string } | { kind: "list" }
  | { kind: "read"; ref: string } | { kind: "delete"; ref: string }; // ref "" = missing
export function parseStoryCommand(request: string): StoryCommand | undefined;
export function parseGradeScore(reply: string): string | undefined;           // "7", "7.5"
export function extractStory(message: string, o?: { quotedByCoach?: boolean }): string | undefined;
export function findStories<T extends { title: string }>(stories: T[], ref: string): T[]; // 0, 1 or several
export function defaultTitle(story: string): string;                           // first six words
```
`lib/quoted-text.ts` also exports `QUOTE_MARKER = "\n\n[The user is replying to this earlier message:]\n"`, used by `withQuotedText`.

- [ ] **Step 1: Write the failing tests**

```ts
const words = (n: number, w = "word") => Array(n).fill(w).join(" ");
const grade = "## Story Score\n**Overall: 7/10**\n\n| Dimension | Score |\n| Hook | 6/10 |";

it("parses the four commands however a phone types them", () => {
  expect(parseStoryCommand("Save the last graded story.")).toEqual({ kind: "save", name: undefined });
  expect(parseStoryCommand("save last story as The Lost Key")).toEqual({ kind: "save", name: "The Lost Key" });
  expect(parseStoryCommand("List my stories")).toEqual({ kind: "list" });
  expect(parseStoryCommand("read the story 2")).toEqual({ kind: "read", ref: "2" });
  expect(parseStoryCommand('delete story "The Lost Key".')).toEqual({ kind: "delete", ref: "The Lost Key" });
  expect(parseStoryCommand("delete story")).toEqual({ kind: "delete", ref: "" });
});
it("leaves other requests alone", () => {
  for (const r of ["save Family members", "read my email", "list tasks", "write a story about a key"])
    expect(parseStoryCommand(r)).toBeUndefined();
});
it("recognises a grade despite format drift", () => {
  expect(parseGradeScore(grade)).toBe("7");
  expect(parseGradeScore("**Overall:** 7.5/10\n| **Hook** | 6/10 |")).toBe("7.5");
});
it("is not a grade without both the overall line and the Hook row", () => {
  expect(parseGradeScore("You got Overall: 7/10 because the hook was slow.")).toBeUndefined();
  expect(parseGradeScore("| Hook | 6/10 |")).toBeUndefined();
});
it("keeps the user's words and drops the quoted block", () => {
  expect(extractStory(words(30) + QUOTE_MARKER + words(80, "q"))).toBe(words(30));
});
it("takes the quoted text when the request is short", () => {
  expect(extractStory("grade this" + QUOTE_MARKER + words(40, "q"))).toBe(words(40, "q"));
});
it("never takes coach text or short text as a story", () => {
  expect(extractStory("ok" + QUOTE_MARKER + words(40, "q"), { quotedByCoach: true })).toBeUndefined();
  expect(extractStory("ok" + QUOTE_MARKER + grade + " " + words(40))).toBeUndefined();
  expect(extractStory(words(29))).toBeUndefined();
});
it("finds by number, exact title, then partial title", () => {
  const s = [{ title: "The Key" }, { title: "The Key Returns" }];
  expect(findStories(s, "2")).toEqual([s[1]]);
  expect(findStories(s, "#1")).toEqual([s[0]]);
  expect(findStories(s, "the key")).toEqual([s[0]]);
  expect(findStories(s, "key")).toEqual(s);
  for (const r of ["0", "3", "", "moon"]) expect(findStories(s, r)).toEqual([]);
});
```

- [ ] **Step 2:** `pnpm vitest run lib/story-rules.test.ts` — FAIL, module not found.
- [ ] **Step 3:** Implement. The score is the last `N/10` on a line containing `overall`; the Hook row matches `^\s*\|\s*\**hook\**\s*\|` (multiline, case-insensitive). Commands are anchored regexes; strip surrounding quotes and a trailing `.`/`!` from names and refs.
- [ ] **Step 4:** Run the same command — PASS. `pnpm vitest run lib/quoted-text.test.ts` — PASS.
- [ ] **Step 5:** Commit `feat: add story command, grade and story-extraction rules`.

### Task 2: Story store

**Files:** Create `lib/story-store.ts`, `lib/story-store.test.ts`.

**Interfaces — Produces:**
```ts
export type StorySource = "told" | "built";
export interface GradedStory { story: string; score?: string; feedback: string; source: StorySource; title?: string; gradedAt: string }
export interface SavedStory { file: string; title: string; source: StorySource; score?: string; savedAt: string; story: string; feedback: string }
export function recordLastGraded(device: string, chatId: string, graded: GradedStory, baseDir?: string): void;
export function readLastGraded(device: string, chatId: string, baseDir?: string): GradedStory | undefined;
export function saveStory(device: string, chatId: string, s: Omit<SavedStory, "file" | "savedAt">, now?: Date, baseDir?: string): { saved: SavedStory; alreadySaved: boolean };
export function listStories(device: string, chatId: string, baseDir?: string): SavedStory[]; // oldest first
export function deleteStory(device: string, chatId: string, file: string, baseDir?: string): void;
```
`baseDir` defaults to `"devices"`.

- [ ] **Step 1: Write the failing tests** (temp `baseDir` per test)

```ts
const s = { title: "The Lost Key", source: "told" as const, score: "7", story: "Once.\n\n---\n\nTwice.", feedback: "## Story Score\n**Overall: 7/10**" };
const t1 = new Date("2026-12-20T10:00:00Z"), t2 = new Date("2026-12-20T11:00:00Z");

it("saves and reads back exactly", () => {
  saveStory("d", "1@c.us", s, t1, dir);
  expect(listStories("d", "1@c.us", dir)[0]).toMatchObject({ ...s, savedAt: t1.toISOString(), file: "the-lost-key-2026-12-20.md" });
});
it("never overwrites a same-named story", () => {
  saveStory("d", "c", s, t1, dir);
  expect(saveStory("d", "c", { ...s, story: "Other." }, t2, dir).saved.file).toBe("the-lost-key-2026-12-20-2.md");
});
it("saves the same story once", () => {
  saveStory("d", "c", s, t1, dir);
  const again = saveStory("d", "c", { ...s, title: "New name" }, t2, dir);
  expect(again).toMatchObject({ alreadySaved: true, saved: { title: "The Lost Key" } });
  expect(listStories("d", "c", dir)).toHaveLength(1);
});
it("keeps chats apart", () => {
  const { saved } = saveStory("d", "1@c.us", s, t1, dir);
  expect(listStories("d", "2@g.us", dir)).toEqual([]);
  deleteStory("d", "2@g.us", saved.file, dir);
  expect(listStories("d", "1@c.us", dir)).toHaveLength(1);
});
it("cannot leave the stories directory", () => {
  saveStory("d", "../../x", s, t1, dir);
  expect(readdirSync(path.join(dir, "d", "stories"))).toHaveLength(1);
});
it.each(['He said: "no"', "La niña 🌙", "鍵の話", "!!!", "two\nlines"])("handles the name %s", (title) => {
  const { saved } = saveStory("d", "c", { ...s, title }, t1, dir);
  expect(saved.file).toMatch(/^[^/\\]+\.md$/);
  expect(listStories("d", "c", dir)[0].title).toBe(title.replace("\n", " "));
});
it("treats a missing or corrupt last graded story as none", () => {
  expect(readLastGraded("d", "c", dir)).toBeUndefined();
  recordLastGraded("d", "c", { ...s, gradedAt: t1.toISOString() }, dir);
  expect(readLastGraded("d", "c", dir)?.story).toBe(s.story);
  writeFileSync(path.join(dir, "d/stories/c/last-graded.json"), "{");
  expect(readLastGraded("d", "c", dir)).toBeUndefined();
});
```

- [ ] **Step 2:** `pnpm vitest run lib/story-store.test.ts` — FAIL.
- [ ] **Step 3:** Implement. Chat directory: chat id with anything outside `[A-Za-z0-9_@.-]` replaced by `_`, leading dots too. Slug: Unicode letters/digits lowercased, joined by `-`, max 60 chars, fallback `story`. File: frontmatter `title`, `source`, `score`, `saved-at` (read with `parseFrontmatter`/`parseMetadataField` from `langchain-agent-kit`), then story, then `\n\n<!-- feedback -->\n\n`, then feedback; split on the last marker. The title is one line. "Already saved" = a saved story in this chat with identical story text. Skip unreadable files in `listStories`.
- [ ] **Step 4:** Run — PASS.
- [ ] **Step 5:** Commit `feat: store saved stories per device and chat`.

### Task 3: Story commands

**Files:** Create `lib/story-commands.ts`, `lib/story-commands.test.ts`. Modify `bot.ts` (import; help text at ~line 295; a branch right after `request` is computed, before `help`/`save … members`).

**Interfaces — Consumes:** Tasks 1 and 2. **Produces:** `export function handleStoryCommand(cmd: StoryCommand, device: string, chatId: string, now?: Date, baseDir?: string): string` (the reply text).

Reply copy:
- Saved: `Saved "<title>" as story <n>.` Already: `Already saved as story <n>: "<title>".`
- Nothing: `No graded story to save yet. Tell the story coach a story first.`
- List line: `<n>. <title> — <score>/10, YYYY-MM-DD (told|built)`; no score: `not reviewed`. Empty: `No saved stories yet.`
- Read: `*<title>*`, blank line, story, blank line, feedback.
- Delete: `Deleted story <n>: "<title>". Later numbers move down by one.`
- Not found: `No saved story "<ref>". Use "@ai list stories".` Several: `Several stories match "<ref>":` + their numbered lines + `Use the number.`
- Missing ref: `Usage: @ai read the story <name or number>` / `Usage: @ai delete story <name or number>`

- [ ] **Step 1: Write the failing tests** (seed with `recordLastGraded` / `saveStory`)

```ts
it("says when there is nothing to save", () => expect(run({ kind: "save" })).toMatch(/No graded story/));
it("saves the last graded story under the given name, else its first six words", /* title equals name; else defaultTitle(story) */);
it("answers Already saved the second time", () => { seed(); run({ kind: "save" }); expect(run({ kind: "save" })).toMatch(/Already saved as story 1/); });
it("lists, reads and deletes by number and name", /* list line format; read contains story and feedback; delete removes and names it */);
it.each(["0", "9", "key", "moon"])("deletes nothing for %s", (ref) => {
  seedTwo("The Key", "The Key Returns");
  run({ kind: "delete", ref: ref === "key" ? "Key" : ref });
  expect(listStories("d", "c", dir)).toHaveLength(2);
});
```

- [ ] **Step 2:** `pnpm vitest run lib/story-commands.test.ts` — FAIL.
- [ ] **Step 3:** Implement the handler. In `bot.ts`, `parseStoryCommand(request)` → `await message.reply(handleStoryCommand(cmd, deviceName, chatId))`, with a try/catch replying `Sorry, I could not do that with your stories.`; it is the first branch of the existing `if/else` chain. Add four lines to `@ai help`.
- [ ] **Step 4:** Run — PASS.
- [ ] **Step 5:** Commit `feat: add story save, list, read and delete commands`.

### Task 4: Capture graded stories

**Files:** Create `lib/story-capture.ts`, `lib/story-capture.test.ts`. Modify `named-agents.ts` (`callNamedAgent`, ~line 243), `bot.ts` (the two owner-routed `callNamedAgent` calls, voice ~line 277 and text ~line 515).

**Interfaces — Produces:**
```ts
export function recordCoachReply(device: string, localThreadId: string, message: string, reply: string,
  o?: { quotedByCoach?: boolean; now?: Date; baseDir?: string }): void; // never throws
// callNamedAgent opts gains: quotedByCoach?: boolean
```

- [ ] **Step 1: Write the failing tests**

```ts
it("records story, score and feedback on a grade", /* readLastGraded matches {story, score:"7", feedback: reply, source:"told"} */);
it.each(["scheduled:daily-story:1", "1@c.us:story-review"])("records nothing for thread %s", /* undefined */);
it("records nothing when the reply is not a grade", /* a follow-up answer keeps the earlier lastGraded */);
it("does not throw when the store fails", /* baseDir is a regular file */);
```

- [ ] **Step 2:** `pnpm vitest run lib/story-capture.test.ts` — FAIL.
- [ ] **Step 3:** Implement. In `callNamedAgent`, await the `loggedTurn` result; if `agentName === "story-coach"`, call `recordCoachReply`; return the reply. In `bot.ts` pass `{ quotedByCoach: true }` when `owner === "story-coach"`. Replay and the side panel do not use `callNamedAgent`.
- [ ] **Step 4:** Run — PASS; `pnpm test` — all pass.
- [ ] **Step 5:** Commit `feat: capture stories the story coach grades`.

### Task 5: Delegation passes the user's words to the story coach

**Files:** Modify `middleware/agent-delegation-middleware.ts`, `agent.ts` (`runDefaultAgent`), `middleware/agent-delegation-middleware.test.ts`.

**Interfaces:** `runDefaultAgent` puts `configurable.user_message = extractText(content)` unless `localThreadId` starts with `scheduled:`. `delegate_to_agent` sends that instead of `task` when `agentName === "story-coach"` and it is non-empty.

- [ ] **Step 1: Write the failing tests**

```ts
it("gives the story coach the user's own message", /* configurable {thread_id:"device:d:c", user_message:"my exact story"}, task "summary" → runner got "my exact story" */);
it("leaves other agents' tasks alone", /* agentName "mail" → "summary" */);
it("uses the task when there is no user message", /* replay and side panel */);
```

- [ ] **Step 2:** `pnpm vitest run middleware/agent-delegation-middleware.test.ts` — FAIL on the first.
- [ ] **Step 3:** Implement both changes.
- [ ] **Step 4:** Run — PASS (the existing four-argument assertion still holds).
- [ ] **Step 5:** Commit `feat: pass the user's own words when delegating to the story coach`.

### Task 6: Story-builder saves through `save_built_story`

**Files:** Create `tools/save-built-story.tool.ts`, `tools/save-built-story.tool.test.ts`. Modify `named-agents.ts` (`namedOnlyTools`; `destinationChat` opt → `configurable.destination_chat`), `agent.ts` (same opt), `middleware/agent-delegation-middleware.ts` (forward it), `scheduler.ts` (`fireTask` passes `destinationChat: chatId`), `agents/story-builder/agent.md`, `agents/story-builder.test.ts`, `tools/replay/index.ts`.

**Interfaces — Produces:**
- `createSaveBuiltStoryTool(baseDir?: string)` and `saveBuiltStoryTool`, name `save_built_story`, schema `{ title: string; theme: string; story: string; review: string; score?: string }`. Returns `Saved "<title>" as story <n> (stories/<chat>/<file>).`
- Chat = `configurable.destination_chat`, else `resolveThreadChat`'s `chatId`, else `"unfiled"`; device from `resolveDeviceDir`.
- With a `score`, also `recordLastGraded` with the same story text and `source: "built"`.
- Stored story text is `_<theme>_`, blank line, story. `feedback` is `review`.
- `RunNamedAgent` gains an optional 5th argument `{ destinationChat?: string }`, passed only when set.

- [ ] **Step 1: Write the failing tests**

```ts
it("saves under the chat of the builder's thread and marks it last graded", /* thread "device:d:agent:story-builder:1@c.us" → listStories("d","1@c.us") source "built"; readLastGraded title matches; `save` command answers Already saved */);
it("files a scheduled run under the destination chat", /* thread "device:d:agent:story-builder:scheduled:t:1", destination_chat "9@g.us" */);
it("saves an unreviewed draft without making it graded", /* no score → saved, readLastGraded undefined */);
it("delegation forwards destination_chat", /* runner's 5th argument */);
```
In `agents/story-builder.test.ts`: `allowedTools` contains `save_built_story` and not `my_write_file`; content matches `/save_built_story/` and `/3 reviews/`. Replace the `stories/` + "never overwrite" assertions.

- [ ] **Step 2:** `pnpm vitest run tools/save-built-story.tool.test.ts agents/story-builder.test.ts` — FAIL.
- [ ] **Step 3:** Implement. In `agent.md`: `allowed-tools: consult_story_coach, save_built_story`; replace the "Saving" section: call `save_built_story` once with the final version; if it was not reviewed, omit `score` and say so in `review`; the final answer reports the story number instead of a file path. In `tools/replay/index.ts` add a `save_built_story` mock (same schema) writing `stories/<title>.md` into `sb.files` via `sb.normalizePath`, with `/` replaced by `-`.
- [ ] **Step 4:** `pnpm test` — all pass (`replay-agents.test.ts` proves the mock exists).
- [ ] **Step 5:** Commit `feat: story-builder saves stories into the chat's collection`.

### Task 7: Documentation and hand check

**Files:** `docs/domain/{README,glossary,context-map,model,open-questions}.md`, `docs/user-guides/features.md` (command list ~line 109), `docs/user-guides/manual.md`, `whatsap/CLAUDE.md` (Story builder paragraph), the spec's status line.

- [ ] **Step 1:** Remove the `PLANNED` markers and make the entries match what was built; in the Agent Catalogue `ReviewLoop` note that the builder saves with `save_built_story`; add step "story commands" to the routing policy; add the four commands to the user guides.
- [ ] **Step 2:** `grep -rn "saved-stories-design" docs/domain` — no output.
- [ ] **Step 3:** `pnpm test` — all pass.
- [ ] **Step 4:** Commit `docs: document saved stories`.
- [ ] **Step 5 (needs the running containers; ask the user first):** in a test chat: tell the coach a story → save → list → read 1 → delete 1; then ask the builder for a story and check it appears in the list. Report what was not run.
