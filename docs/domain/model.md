# Domain model (core contexts)

Status: **UNVALIDATED**. Invariants are those the code enforces today (cited) plus rules the docs state. `ASSUMED`
marks anything inferred. Names use the glossary literally.

## 1. Conversation

**Aggregate: `Thread`** (identity: `DeviceName` + optional `AgentName` + `ChatId`, or `ScheduledRun`)
- Invariants
  - A thread id always carries its device prefix; the optional `agent:<name>:` namespace separates a specialist's
    history from the default agent's in the same chat (`lib/devices.ts`, `lib/thread-chat.ts`).
  - A scheduled run has **no current chat**: it has only the task's destination (`resolveThreadChat` → `scheduled`).
  - A reply never carries a **leaked tool call**. A turn that ends on one fails (a scheduled task stays due and is
    retried); one written beside a real call is removed from the reply.
  - `clear session` resets *every* agent's thread of that chat, and deletes that chat's conversation notes.
- Commands: `route(message)`, `clearSession(device, chat)`.
- Events: `ReplyRouted`, `SessionCleared`.

**Value objects:** `DeviceName` (regex), `ChatId`, `AgentName` (regex `^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$`),
`ThreadId` (parse/format), `MessageOwner` (shortId → AgentName).

**Routing policy** (`bot.ts`, priority order, `ASSUMED` from reading the dispatch)
1. Own voice reply echoes are ignored.
2. A pending mail draft + `yes`/`no` → mail confirmation (before any agent).
3. Audio from an allow-listed chat → transcribe → default agent (or the quoted message's owner).
4. `@ai` + built-in command (story commands first, one line except `save this story` — a `read`/`delete` that matches nothing and reads like a sentence falls through — then `help`, `clear session`, `list …`, `save <chat> members`, `schedule`, `mail`, `@agent`).
5. `@ai` + free text → the **owner of the quoted message** if recorded, else the default agent.
Image/voice/text attached or quoted is added to the request.

## 2. Agent Catalogue

**Aggregate: `AgentDefinition`** (identity: `AgentName`; source of truth `agents/<name>/agent.md`)
- Invariants
  - The name is validated before touching the file system (path-traversal safe).
  - `allowed-tools` absent = every shared tool; `[]` = none; present = exactly that subset (distinction is
    intentional, see `parseMetadataListField`).
  - **Named-only tools** (mail, post queue, consult, `save_built_story`) are reachable only by agents that list them.
  - Only the default agent delegates; a named agent never does ⇒ no delegation cycles.
  - A delegation to `story-coach` carries the user's own message, then the model's task as context.
  - A coach never has the `consult_*` tool ⇒ no review loops.
- Commands: `define`, `listHeaders`, `build(device, name)` (one instance per device per agent).

**Prompt rules** (default agent and `post-writer`; instructions to the model, not enforced by code): content is in
the language the user asked for, else the language of their request, never one inferred from timezone, location
or name; an assumption that changes the result is confirmed with the user first (a scheduled run cannot ask, so it
takes the most cautious choice and states it); a delegated task adds no requirement the user did not state.

**Policy: `ReviewLoop`** (builder ↔ coach): ≤ 3 reviews; stop at score ≥ 8; save the best, not the last; never
overwrite an existing saved file (`-2`, `-3`); never invent business facts (pitch). The story-builder saves with
the named-only tool `save_built_story`, so code picks the file and the chat.

**Policies enforced by middleware** (all are domain rules expressed as middleware today):
`FetchOnlySeenUrls` (fetch allowed only for URLs from user text or tool results), `ToolBudget` (no more tool calls
after the budget; answer with what was found), `ToolErrorsAreReadable`, `VisionRouting` (images → vision model for
the whole tool loop of that turn).

**Browser profile** is a restriction of this aggregate: tool subset, specialists subset, read-only memory. Adding a
tool that writes, sends or runs needs a confirmation step in the panel.

## 3. Scheduled Tasks

**Aggregate: `ScheduledTask`** (identity: `(DeviceName, TaskName)`; file `devices/<d>/tasks/<name>.md`)
- Fields: `description`, `scheduleType` (`once` | `recurring`), `schedule` (ISO datetime | cron),
  `destinationChat`, `createdByChat`, `status` (`active` | `paused`), `lastRun`.
- Invariants
  - Name is slugged from the description and validated (`NAME_RE`); no collision on create (`ASSUMED`: error).
  - `once` ⇒ ISO datetime; `recurring` ⇒ valid cron (`cron-parser`).
  - A one-off task is **archived after its single run** (reason `completed`, or `failed` if it hits the recursion limit twice); a recurring one is archived only when cancelled.
    "Active" ≡ "present in `tasks/`" — the archive location is the state.
  - Recurring tasks keep **task memory** between runs; one-off tasks never touch it.
  - A task runs only while its device is **connected**. It stays due while the device is not.
  - A run that errors stays due and is retried after 10 minutes, with no limit on retries. A run that hits the
    recursion limit is retried once after 10 minutes, then given up until the next schedule.
  - A run uses a fresh isolated thread, so it cannot read a live chat's history, and receives **no user facts**.
  - One device's failing task never blocks another device; a slow run never overlaps the next tick of its device.
- Commands: `schedule`, `cancel`, `list`, `fire(now)`. Events: `TaskScheduled`, `TaskFired`, `TaskArchived(reason)`.
- Policy: `IsDue(task, now, lastRun)` — pure; today embedded in `scheduler.ts` (see open questions).

## 4. Outbound Mail Approval

**Aggregate: `PendingDraft`** (identity: `(DeviceName, ChatId)`; in memory)
- Invariants
  - **The agent can only queue; only a human `yes` in the same chat sends.** Confirmation is matched by
    `parseConfirmation` in code, never by the LLM (prompt-injection safe).
  - One draft per chat: a new draft replaces the previous one.
  - A draft expires after 15 minutes (`PENDING_TTL_MS`) and is lost on restart — failing safe.
  - `no` / `cancel` discards. Anything else is not a confirmation (and the draft stays until expiry, `ASSUMED`).
  - A sent message is also copied to the Sent folder.
- Commands: `queue(draft)`, `confirm`, `discard`. Events: `DraftQueued`, `DraftSent`, `DraftDiscarded`,
  `DraftExpired`.
- Reading mail is headers-only for lists and one message at a time in pages.
- Exception: a job announcement e-mail is not a `PendingDraft`. It is sent with no `yes`, to the address in the settings, with text that code writes.

## 4b. Post Proposal (browser channel → generate-posts)

**Aggregate: `PostProposal`** (identity: `(DeviceName, panel conversation)`; in memory; `lib/pending-post.ts`, same shape as `PendingDraft`)
- Invariants
  - **The agent can only propose; only the user's Confirm in the panel starts the pipeline.** The proposal id is made in
    code and never shown to the model; confirmation must carry that exact id (`takePendingPost`), so page text
    cannot start a run.
  - The user sees the **whole prompt** before confirming (plain text, never rendered).
  - One proposal per conversation: a new one replaces the previous one; it expires after 15 minutes and is lost on
    restart (fails safe).
  - An **animation is never published**; the user may switch publishing off for an image post, never on for an animation.
  - One run at a time: a second Confirm while a run goes is refused (409), and the pipeline itself refuses if other
    prompts are queued.
- Commands: `propose` (`post_propose`, `post-writer` only), `confirm(publish?)`, `discard`. Events: `PostProposed`,
  `PostConfirmed` (starts a **Post run**), `PostDiscarded`, `PostProposalExpired`.
- **Post run** (`lib/post-runs.ts`): `running → succeeded | failed`, with the pipeline's step/progress; the panel polls
  `POST /api/browser/post/state`. In memory.
- Browser-profile consequence: `post-writer` is now in `BROWSER_AGENTS`, with `post_propose` as its only post tool;
  `post_generate` is not available there.

**File storage and the pipeline**
- A storage scope cannot be left: a path that goes above it is an error. A device's file tools use the device scope
  in each mount. This does not bind `execute_bash`.
- `PLANNED (spec: 2026-12-22-file-storage-design.md)` Only one runner processes a prompt queue at a time. The **run lock** expires 10 minutes after its last update.
- `PLANNED (spec: 2026-12-22-file-storage-design.md)` A runner that loses its run lock does not publish.

## 4c. Outbound Sharing

**Aggregate: `OutboundMessage`** (a *pending message* while it waits) (identity: `(DeviceName, id)`; kept in `OUTBOX_DIR`, default `/s3/outbox`)
- Invariants
  - **The agent can only queue; only the user sends, from the web UI.**
  - It has text, a file, or both. The file is a copy made at queue time (maximum 64 MB).
  - A recipient is a chat of the same device.
  - The text does not start with `@ai` or `!ping`: the bot would read it as a request.
  - A file comes from the folder of the device, or from a file link of the generation server or of
    `generate-posts`.
  - The record and the file stay after a send; a discard of a never-sent message removes both.
  - One send of a message at a time. A send does not continue after a restart.
  - A send is refused if the message has deliveries that the user did not see.
  - A delivery is *sent* only when WhatsApp confirms it (120 s limit). No confirmation is *failed*.
- States: pending → sending → sent, or partly failed (the user can send again, to failed or other recipients).
- Commands: `queue`, `send(recipients)`, `discard`. Events: `MessageQueued`, `DeliveryCompleted`, `DeliveryFailed`,
  `MessageDiscarded`.
- Policies: the bot sends to one recipient at a time, with a pause (`OUTBOX_SEND_INTERVAL_MS`, default 3000).
  A video or a GIF that WhatsApp refuses as media goes as a document.
- Code: `whatsap/lib/outbox.ts`, `lib/outbox-source.ts`, `lib/outbox-delivery.ts`, `outbox-api.ts`,
  `tools/queue-message.tool.ts`; `ui/pages/share.vue`. The events are not objects in the code.

## 4d. Job Watch

**Aggregate: `JobWatch`** (identity: page URL; owned by the extension server)
- Invariants
  - A parsing recipe is data. No code from a model or a page runs.
  - A recipe is kept only if it finds one or more jobs and each job has a different identity.
  - The identity of a job posting is its URL with only the query parameters that the recipe names. If it has none
    of them, all parameters stay but the known tracking ones.
  - A check where two different jobs get one identity failed: it records and announces nothing.
  - Publish date, salary range and job type are optional. Job type is `remote`, `on-site`, `mixed` or empty; code sets it.
  - A change of an optional value does not make a job posting new.
  - The first check, and the first check after a new recipe, is the baseline: it announces nothing.
  - A job posting is announced a maximum of one time by e-mail and one time in the Jobs chat, unless the
    connection fails after the send.
  - A check is due 24 hours after the last good check, or 1 hour after a failed check.
  - A check that finds no job failed. Three failures in sequence send one warning e-mail.
  - A check posts a maximum of 20 job postings.
  - The recipients are settings. Page text cannot change them.
- Commands: `watchPage`, `stopWatch`, `recordCheck`, `announce`. Events: `PageWatched`, `JobPostingsFound`,
  `JobPostingAnnounced`, `RecipeStoppedWorking`.
- Code: `ai-extension/server/job-learn.ts` (`learnRecipe`), `job-recipe.ts`, `job-posting.ts`, `job-watch.ts` (`isDue`),
  `job-check.ts` (the check and the announcement), `job-store.ts`, `job-routes.ts`; `extension/src/background/jobChecks.ts`;
  `whatsap/jobs-api.ts`, `lib/job-announcement.ts`. The events are not objects in the code.

## 5. Memory & Compaction

**Aggregates:** `UserFacts` (per device) and `ConversationNotes` (per device + agent + chat). Append-only Markdown.
- Invariants
  - **Save before remove**: the runner persists the extraction, then drops messages; a strategy cannot lose data.
  - Memory is append-only; a model never rewrites it (it drops parts). Newer lines win.
  - Notes are size-capped (`NOTES_MAX_CHARS`).
  - User facts are **saved only from a direct chat** and **not shown in group chats or scheduled runs** (privacy).
  - Scheduled threads are never compacted (`parseConversation` → `undefined`).
- Port: `CompactionStrategy { select(messages): n; extract(...): Extraction }`; default `extract-notes`
  (trigger 10, count 5, `none` disables).
- Known limit (ADR): messages not yet compacted are lost on restart.

## Supporting contexts (modelled lightly)

- **Practice Library.** Aggregate `PracticeCollection` (`DeviceName`, `ChatId`, `PracticeKind` = `story` | `pitch`): saved
  pieces and at most one last graded piece (`lib/practice-store.ts`; rules in `lib/practice-rules.ts`). A chat has one
  collection per kind, in `devices/<d>/stories/<chat>/` and `devices/<d>/pitches/<chat>/`. Invariants:
  - A told piece keeps the user's exact words; a coach prompt or feedback is never one. A *graded* told story is at
    least 30 words and a told pitch at least 20 (`ASSUMED`); `save this story` / `save this pitch` keeps any
    non-empty text, with no score or feedback.
  - Only a reply with an overall score and a score table is a grade; a repeated score table is not a new one.
  - A grade with no usable text leaves nothing to save: an older piece is never saved in its place.
  - A chat's last graded story and last graded pitch are separate; grading one never replaces the other.
  - Review drafts, scheduled coaching, replays and the side panel record nothing.
  - A chat's commands reach only its own collection (not a boundary against the agent's file and shell tools).
  - Saving never overwrites; the same text is saved once per chat and kind. Each version a user saves is its own
    entry: versions are never merged or compared.
  - A built piece from a scheduled run belongs to the task's destination chat.
  - Commands, per kind: `recordGrade`, `savePiece`, `listPieces`, `readPiece`, `deletePiece`
    (`save the last graded story|pitch`, `list stories|pitches`, `read the story|pitch`, `delete story|pitch`).
    `save this story|pitch [as <name>]: <text>` is the one command that may span several lines.

- `PLANNED (spec: 2026-12-22-file-storage-design.md)` Practice Library files can be in `/s3`. The Practice Library rules do not change.

- **Device Management.** `DeviceConfig {name, label, status}`; connection state machine
  `pending → connected → disconnected`; QR pending timeout destroys the client and sets `disconnected`; the status
  registry is in memory only. Pairing a new device writes `new-devices/<name>.md` (UI) and is picked up on boot.
- **Run Observability & Replay.** `Turn`/`Event` log (SQLite, private, git-ignored). Invariant: **a replay can never
  reach a real side effect** — mock tools only, in-memory sandbox, delegated coaches also run in the sandbox with
  the replay model; tools that only call another agent are not mocked, tools that change something are.
- **Browser Channel.** Restricted profile + the extension server's `Knowledge` (form-filling database), which is
  deliberately outside the agent's tools (page HTML is untrusted).
- **Field draft** (Browser Channel): one open draft for one selected field. The page changes only on the
  user's **Fill in**, and the form is never submitted. Facts about the user come only from `Knowledge` or from text
  the user types for this draft. A missing fact is reported, not invented. Options and character limits of the page
  are obeyed. The extension server owns it; the bot does not take part.

## Event catalogue (as named in this model; **not implemented as code events today**)

`PostProposed`, `PostConfirmed`, `PostDiscarded`, `PostProposalExpired`, `MessageRouted`, `SessionCleared`, `TaskScheduled`, `TaskFired`, `TaskArchived`, `DraftQueued`, `DraftSent`,
`DraftDiscarded`, `DraftExpired`, `ConversationCompacted`, `DeviceConnected`, `DeviceDisconnected`,
`TurnLogged`, `TurnReplayed`.

`PageWatched`, `JobPostingsFound`, `JobPostingAnnounced`, `RecipeStoppedWorking`.
