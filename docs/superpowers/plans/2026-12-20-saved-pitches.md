# Saved Pitches Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a chat save, list, read and delete pitches (graded by the pitch coach, written by the pitch-builder, or typed by the user), the way it already does for stories.

**Architecture:** The story library takes a `PracticeKind` (`"story" | "pitch"`). The `story-*` files are renamed to `practice-*` and every function takes the kind. A per-kind table holds the coach name, folder, nouns and minimum words. Story behaviour must not change.

**Tech Stack:** Node 26 native TypeScript, vitest (`cd whatsap && pnpm test <path>`), LangChain tools, zod.

**Spec:** `docs/superpowers/specs/2026-12-20-saved-pitches-design.md` (builds on `2026-12-20-saved-stories-design.md`).

## Global Constraints

- Story replies, file locations and commands keep working word for word. Existing story tests change only by the new `practiceKind` argument and the renames below.
- Pitch folder `devices/<device>/pitches/<chat>/`; story folder stays `devices/<device>/stories/<chat>/`.
- A told pitch is at least 20 words; a told story at least 30. `save this pitch` keeps any non-empty text.
- A chat's last graded story and last graded pitch are separate files (`last-graded.json` in each folder).
- Each saved version is its own entry; the same exact text is saved once per chat and kind.
- Code names come from `docs/domain/glossary.md`: *practice kind*, *piece* (a saved or graded story or pitch), *graded*, *last graded*, *saved*.
- Commit prefix `feat:` / `docs:`; end commit messages with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Do not push.
- Never use a model costlier than the user's (Sonnet) for any delegated work.

## Review Focus

- A pitch-coach table ("Hook / Opening", "Overall: 8/10") is recognised as a grade; a follow-up answer repeating the table is not a new grade.
- Grading a pitch never replaces the last graded story, and the reverse.
- `list pitches` never shows stories and `list stories` never shows pitches, even when both folders hold files.
- A message such as "read the pitch and tell me what you think" or "save this pitch to a file called x" goes to an agent.
- `pitch-builder` in a scheduled run saves under the task's destination chat.

---

### Task 1: Rename to `practice-*` and add the practice kind (stories unchanged)

**Files:**
- Rename (use `git mv`, with their tests): `whatsap/lib/story-rules.ts` → `practice-rules.ts`, `story-store.ts` → `practice-store.ts`, `story-commands.ts` → `practice-commands.ts`, `story-capture.ts` → `practice-capture.ts`; `whatsap/tools/save-built-story.tool.ts` → `save-built-piece.tool.ts`
- Modify: `whatsap/bot.ts`, `whatsap/named-agents.ts`, `whatsap/tools/replay/index.ts` (imports only here), every renamed test.

**Interfaces:**
- Produces, in `practice-rules.ts`:
  - `type PracticeKind = "story" | "pitch"`
  - `PRACTICE: Record<PracticeKind, { coach: string; folder: string; noun: string; plural: string; minWords: number }>` with `story: {coach:"story-coach", folder:"stories", noun:"story", plural:"stories", minWords:30}`, `pitch: {coach:"pitch-coach", folder:"pitches", noun:"pitch", plural:"pitches", minWords:20}`
  - `practiceKindOfCoach(agentName: string): PracticeKind | undefined`
  - `type PracticeCommand = { practiceKind: PracticeKind } & ({kind:"save";name?:string} | {kind:"list"} | {kind:"read";ref:string} | {kind:"delete";ref:string} | {kind:"keep";name?:string;text:string})` (`keep`'s `story` field becomes `text`)
  - `parsePracticeCommand(request: string): PracticeCommand | undefined` (still stories only in this task, `practiceKind: "story"`)
  - `extractTold(message: string, practiceKind: PracticeKind, o?: { quotedByCoach?: boolean }): string | undefined` (was `extractStory`; minimum words from `PRACTICE[practiceKind].minWords`)
  - `findPieces` (was `findStories`), `defaultTitle`, `parseGradeScore`, `gradeTable`, `looksLikeSentence` unchanged.
- Produces, in `practice-store.ts`: `GradedPiece` and `SavedPiece` (field `story` renamed `text`), and
  `savePiece(device, chatId, practiceKind, piece, now?, baseDir?)`, `listPieces(device, chatId, practiceKind, baseDir?)`, `deletePiece(device, chatId, practiceKind, file, baseDir?)`, `recordLastGraded(device, chatId, practiceKind, graded, baseDir?)`, `readLastGraded(device, chatId, practiceKind, baseDir?)`. The folder is `PRACTICE[practiceKind].folder`. `readLastGraded` also accepts an older `last-graded.json` that has `story` instead of `text`. Saved `.md` files keep their format.
- Produces, in `practice-commands.ts`: `handlePracticeCommand(cmd: PracticeCommand, device, chatId, now?, baseDir?): string | undefined`.
- Produces, in `practice-capture.ts`: `recordCoachReply(practiceKind, device, localThreadId, message, reply, o?)`; the review thread suffix is `:${PRACTICE[practiceKind].noun}-review`.
- Produces, in `save-built-piece.tool.ts`: `createSaveBuiltPieceTool(practiceKind, baseDir?)`, `saveBuiltStoryTool` (tool name `save_built_story`, as today). The story tool's body field stays `story`.

- [ ] **Step 1: Rename the files and tests with `git mv`; fix imports and renamed identifiers** so the project compiles. Add `practiceKind` arguments to the existing tests (all `"story"`), `story` → `text` in test data, and the `PracticeCommand.practiceKind` field to parse expectations.
- [ ] **Step 2: Add a failing test** in `practice-store.test.ts`: `savePiece(..., "pitch", ...)` writes under `<base>/d/pitches/c/`, `listPieces(..., "story", ...)` does not see it, and `readLastGraded("d","c","pitch")` is independent of `readLastGraded("d","c","story")`. Add one for a legacy `last-graded.json` with a `story` key. Run `cd whatsap && pnpm test lib/practice-store` — expect FAIL on the new tests only.
- [ ] **Step 3: Implement** the kind table and the folder/kind plumbing in `practice-store.ts`, `practice-rules.ts`, `practice-capture.ts`, `practice-commands.ts`, the tool factory; call sites in `bot.ts` and `named-agents.ts` pass `"story"`.
- [ ] **Step 4: Run the whole suite.** `cd whatsap && pnpm test` — expect all green (503 tests, the same count as before this task).
- [ ] **Step 5: Commit** `feat: key the story library by practice kind`.

---

### Task 2: Parse the pitch commands

**Files:**
- Modify: `whatsap/lib/practice-rules.ts`
- Test: `whatsap/lib/practice-rules.test.ts`

**Interfaces:**
- Consumes: `PRACTICE`, `PracticeCommand` (Task 1).
- Produces: `parsePracticeCommand` also returns `practiceKind: "pitch"` for pitch commands; `extractTold(msg, "pitch")` needs 20 words.

- [ ] **Step 1: Write failing tests** (same table style as the story ones): `"save the last graded pitch as The Elevator"` → `{practiceKind:"pitch", kind:"save", name:"The Elevator"}`; `"List my pitches"`; `"read the pitch 2"` → read ref `"2"`; `'delete pitch "The Elevator".'`; `"delete pitch"` → ref `""`; `"save this pitch as Demo day: We help freelancers invoice."` → keep with that name and text; `"save this pitch"` → keep with `text: ""`; trailing "please" tolerated. Stay undefined: `"save this pitch to a file called x"`, `"read the pitch\nI help freelancers invoice faster. Grade it"`. Also `extractTold`: 19 words → undefined, 20 words → text, for `"pitch"`; the same 20 words for `"story"` → undefined.
- [ ] **Step 2: Run** `cd whatsap && pnpm test lib/practice-rules` — expect FAIL.
- [ ] **Step 3: Implement** by making the noun in each regex an alternation of the kinds' `noun`/`plural`, and setting `practiceKind` from the noun matched. Keep every story result identical.
- [ ] **Step 4: Run** the same command — expect PASS; then `pnpm test` — all green.
- [ ] **Step 5: Commit** `feat: parse the pitch commands`.

---

### Task 3: Answer the pitch commands

**Files:**
- Modify: `whatsap/lib/practice-commands.ts`
- Test: `whatsap/lib/practice-commands.test.ts`

**Interfaces:**
- Consumes: `handlePracticeCommand`, store functions (Task 1), parser (Task 2).
- Produces: reply texts per kind. Story texts are unchanged; for pitches replace the noun and plural:
  `No saved pitches yet.`, `No graded pitch to save yet. Tell the pitch coach a pitch first.`, `Saved "<t>" as pitch 1.`, `Already saved as pitch 1: "<t>".`, `Usage: @ai save this pitch as <name>: <pitch>`, `Usage: @ai read the pitch <name or number>`, `Usage: @ai delete pitch <name or number>`, `No saved pitch "<ref>". Use "@ai list pitches".`, `Deleted pitch 1: "<t>". Later numbers move down by one.`, and the could-not-capture text with "pitch" and "pitch coach" ("Send it to the coach in one message (at least 20 words), then save.").

- [ ] **Step 1: Write failing tests** mirroring the story ones for pitches: save after `recordLastGraded(..., "pitch", ...)`, save with name, default name (first six words), `Already saved`, list line `1. A — 8/10, 2026-12-20 (told)`, read, delete by number/name, ambiguous match, nothing graded, `keep` saves unreviewed. Plus kind separation: a saved story is not listed by `list pitches` and a story grade is not saved by `save the last graded pitch`.
- [ ] **Step 2: Run** `cd whatsap && pnpm test lib/practice-commands` — expect FAIL.
- [ ] **Step 3: Implement** the wording from `PRACTICE[cmd.practiceKind]`.
- [ ] **Step 4: Run** it — PASS; then `pnpm test` — all green.
- [ ] **Step 5: Commit** `feat: answer the pitch commands`.

---

### Task 4: Record pitch-coach grades

**Files:**
- Modify: `whatsap/named-agents.ts` (the `recordCoachReply` call in `callNamedAgent`), `whatsap/middleware/agent-delegation-middleware.ts` (user message for any coach), `whatsap/bot.ts` (the two `quotedByCoach: owner === 'story-coach'`)
- Test: `whatsap/lib/practice-capture.test.ts`, `whatsap/middleware/agent-delegation-middleware.test.ts`

**Interfaces:**
- Consumes: `practiceKindOfCoach`, `recordCoachReply` (Task 1).
- Produces: after a `pitch-coach` turn the chat's last graded pitch is noted exactly as for stories.

- [ ] **Step 1: Write failing tests.** In `practice-capture.test.ts`: a real pitch-coach reply (`## Pitch Score`, `**Overall: 8/10**`, a table with `| Hook / Opening | 7/10 |`) after a 25-word message records `{text, score:"8", source:"told"}` under kind `"pitch"` and nothing under `"story"`; a 19-word message records an empty text; thread `c:pitch-review` and `scheduled:x:1` record nothing; the same table twice is one grade. In the delegation test: `delegate("pitch-coach", { user_message: said })` passes the user's words first, then `[Context from the assistant that passed this on:]` and the task, like `story-coach`; another agent still gets the task only.
- [ ] **Step 2: Run** `cd whatsap && pnpm test lib/practice-capture middleware/agent-delegation` — expect FAIL.
- [ ] **Step 3: Implement.** In `callNamedAgent` use `practiceKindOfCoach(agentName)`; in the middleware replace `agentName === "story-coach"` by `practiceKindOfCoach(agentName) !== undefined`; in `bot.ts` use `practiceKindOfCoach(owner) !== undefined` for `quotedByCoach`.
- [ ] **Step 4: Run** the two files — PASS; then `pnpm test` — all green.
- [ ] **Step 5: Commit** `feat: record pitch-coach grades`.

---

### Task 5: `pitch-builder` saves through code

**Files:**
- Modify: `whatsap/tools/save-built-piece.tool.ts`, `whatsap/named-agents.ts` (`namedOnlyTools`), `whatsap/tools/replay/index.ts` (mock), `whatsap/agents/pitch-builder/agent.md`
- Test: `whatsap/tools/save-built-piece.tool.test.ts`, `whatsap/agents/pitch-builder.test.ts`, `whatsap/tools/replay/replay-tools.test.ts`

**Interfaces:**
- Consumes: `createSaveBuiltPieceTool(practiceKind, baseDir?)` (Task 1).
- Produces: `saveBuiltPitchTool`, tool name `save_built_pitch`, schema `{ title, theme, pitch, review, score? }` (`theme` = pitch type, audience and goal). It saves as `source: "built"` under the thread's chat, or `destination_chat` for a scheduled run, notes it as the last graded pitch when a score is given, and replies `Saved "<t>" as pitch <n> in this chat's saved pitches.`

- [ ] **Step 1: Write failing tests.** Tool: saves to `pitches/<chat>/`, lists with `list pitches`, score `"8/10"` is stored as `8`, a scheduled run uses `destination_chat`, `save the last graded pitch` then answers Already saved. Agent: `pitch-builder`'s allowed tools include `consult_pitch_coach` and `save_built_pitch`, not `my_write_file`, and its text names `save_built_pitch` and no longer tells it to write files itself. Replay: the mock `save_built_pitch` exists and writes nothing real.
- [ ] **Step 2: Run** `cd whatsap && pnpm test tools/save-built-piece agents/pitch-builder tools/replay` — expect FAIL.
- [ ] **Step 3: Implement** the factory's per-kind tool name and body field, export `saveBuiltPitchTool`, add it to `namedOnlyTools` and the replay mock list, and change the pitch-builder's `## Saving` section to call `save_built_pitch` once with the final version (keep the word count and speaking time in the pitch text; drop the file-name rules).
- [ ] **Step 4: Run** the three — PASS; then `pnpm test` — all green.
- [ ] **Step 5: Commit** `feat: pitch-builder saves into the saved pitches`.

---

### Task 6: Wire the commands, help and docs

**Files:**
- Modify: `whatsap/bot.ts` (parse and handle through `parsePracticeCommand`/`handlePracticeCommand`; help lines), `docs/domain/{glossary,model,context-map,README,open-questions}.md`, `docs/user-guides/{features,manual}.md`, `whatsap/CLAUDE.md`, the spec's status line.
- Test: none new in code (bot wiring is checked by hand); a docs check by grep.

**Interfaces:**
- Consumes: everything above.
- Produces: the help lines `@ai save the last graded pitch [as <name>]`, `@ai save this pitch as <name>: <pitch>`, `@ai list pitches`, `@ai read the pitch <name or number>`, `@ai delete pitch <name or number>`.

- [ ] **Step 1: Wire `bot.ts`** and add the five help lines after the story ones.
- [ ] **Step 2: Update the docs to match what was built:** remove every `PLANNED (spec: 2026-12-20-saved-pitches-design.md)` marker (`grep -rn "saved-pitches-design" docs` must find only the spec's own references), rename Story Library to Practice Library in `README.md`, `context-map.md` (table and diagram) and `model.md`, add *practice kind* and *practice piece* to the glossary, describe the pitch commands in `features.md`, `manual.md` and `whatsap/CLAUDE.md`, set the spec status to `implemented`.
- [ ] **Step 3: Run the whole suite:** `cd whatsap && pnpm test` — expect all green; note the count.
- [ ] **Step 4: Commit** `feat: saved pitches commands and docs`.
- [ ] **Step 5 (by hand, after a rebuild):** in WhatsApp, tell the pitch coach a 25-word pitch, then `@ai save the last graded pitch as Test`, `@ai list pitches`, `@ai list stories`, `@ai read the pitch 1`, `@ai delete pitch Test`; ask `@ai @agent pitch-builder <idea>` and list again.
