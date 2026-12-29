# Open questions and model/code alignment

Status: **UNVALIDATED**. Nothing here has been confirmed with the owner of the product.

## A. Questions for the domain owner

1. Can a **paused** task or device be resumed, or is `paused` only a manual file edit? (No command in `@ai help`.)
2. When a draft is pending and the user sends something that is neither `yes` nor `no`, should the draft stay
   until expiry (assumed) or be discarded?
3. A run that errors is retried every 10 minutes with no limit, for one-off and recurring tasks. Should it be given up
   after a number of attempts or a maximum age?
4. Are user facts allowed in **private chats of other people** the device talks to, or only the owner's chat?
5. Is a **voice note** from a non-allow-listed chat ignored silently (assumed) or answered?
6. Should `clear session` also forget **user facts** (assumed: no, only conversation notes)?
7. Are *builder/coach* pairs the start of a general "reviewed work" concept (more pairs: post, essay), or only two
   special cases?
8. `ASSUMED`: 30 words is the shortest text that counts as a told story.
9. Should the per-chat separation of stories also bind the agent's file tools? (Assumed no.)
10. `ASSUMED`: 20 words is the shortest text that counts as a told pitch (a one-sentence pitch is short).

11. A confirmed post run is held in memory only: if the bot restarts mid-run, the panel loses track of it (the pipeline
    may still finish). Is that acceptable, or should the panel recover from the generate-posts API? (`ASSUMED` yes.)
12. Result links are not shown in the panel because the generate-posts URL is internal to Docker. Should the bot
    expose the files through the extension server?
13. `PLANNED (spec: 2026-12-22-file-storage-design.md)` `ASSUMED`: a run lock that is 10 minutes old belongs to a runner that stopped.
14. `PLANNED (spec: 2026-12-22-file-storage-design.md)` `ASSUMED`: one knowledge server writes the knowledge notes at a time.

### generate-posts

15. A job that fails halfway stays `in-progress` and is retried first next run (assumed). Should it be retried
   automatically, parked as `failed`, or alerted? Today a poison prompt could block the queue.
16. Should a **Tip** also get a social post, like a Post (assumed: no)?
17. Why does the post writer allow 15 tool iterations in `post-with-image.js` / `tips-with-image.js` but 5 in
   `post-common.js` (used by video and animation)? Is the difference intended?
18. Is the 500-word social limit the same for all networks (X, LinkedIn, Facebook), or does each need its own length?
19. When both image skills are selected, is the "featured" choice made by the model acceptable, or should an editor choose?
20. Should the pipeline ever publish as anything other than `draft`? (Assumed never.)
21. Are the animation's narrative roles and camera rules final once reference calibration is done, or will the order change?
22. Is the generated-image size (1664×928 vs "1:1 illustration") the same in the pipelines as in `generate-image.js`? The README says 1:1 for pipelines, 1664×928 for the one-off script (`ASSUMED` both true).

### Outbound Sharing

- `ASSUMED`: a file of more than 64 MB is refused.
- `ASSUMED`: recipients are only the chats that the device has, not all contacts.
- The web UI has no login. The owner accepted this with the web UI published only on `127.0.0.1` (2026-12-25).
- Other containers of the Compose network can reach the web UI, and `execute_bash` runs in one of them. A request
  that gives a false `Host` can send a pending message. Is a login for the web UI necessary?

## B. Where the code does not yet express the model (candidates for a later `ddd-deeper-insight` pass)

Candidacy per the skill's test: needs ≥ 4 yes including "a domain expert would recognise the name".

| Concept | Signal (file) | What it might mean | Value |
|---|---|---|---|
| **Message routing policy** | `bot.ts` ~600 lines mixes WhatsApp I/O, command parsing, voice, mail confirmation, owner routing | Extract a pure `routeMessage(input): Route` returning `Help \| ClearSession \| ConfirmDraft \| Audio \| Agent(name) …`; `bot.ts` becomes the adapter | High — most regressions are routing bugs; pure ⇒ testable without WhatsApp |
| **`ThreadId` value object** | Thread-id strings built and regex-parsed in `lib/devices.ts`, `lib/thread-chat.ts`, `lib/compaction/memory-store.ts`, `agent-delegation-middleware.ts` | One `ThreadId` with `parse`/`format` and variants `Chat`, `AgentChat`, `Scheduled` | High — 4 parsers of one format |
| **`IsDue` policy** | `scheduler.ts` embeds due-time logic with polling and delivery | Pure `isDue(task, now)`; scheduler = poll + deliver | Medium |
| **`DraftConfirmation`** | `parseConfirmation` regexes beside the queue in `lib/pending-mail.ts` | Already pure and well named — keep; move to a `domain/` folder only if more policies join it | Low |
| **Task state by location** | `archiveTask` moves the file; status flag `active/paused` also exists | Two representations of "no longer active"; clarify (state VO `Active | Paused | Archived(reason)`) | Medium |
| **`DeviceName` / `AgentName` / `TaskName` regexes** | Three near-identical `NAME_RE` (`lib/devices.ts`, `lib/tasks.ts`, `named-agents.ts`) with *different* rules (agent allows uppercase and `_`) | One safe-name value object or documented differences | Medium |
| **Policies as middleware** | `fetch-url-guard`, `tool-budget`, `tool-error`, `vision-routing` are domain rules living in framework middleware | Keep the decision pure (`shouldAllowFetch(url, seenText)`); middleware only applies it | Medium |
| **Events** | None exist; state changes are log lines | Not needed yet; introduce only if two consumers appear (e.g. notify when a task archives) | Low — do not add speculatively |

### generate-posts

| Concept | Signal (file) | What it might mean | Value |
|---|---|---|---|
| **Shared post steps** | `post-with-image.js`, `tips-with-image.js`, `post-common.js` duplicate fetch/chat/retry code | One `content-production` module imported by all pipelines | High — a fix is made once (backlog item) |
| **`Slug` / `WordLimit` value objects** | `slugify`, `buildUniqueSlug`, `limitWords` are loose functions repeated per file | Pure, unit-tested value objects | Medium |
| **`QueuedPrompt` state** | Directory moves repeated in each `processPromptFile` | One queue module with `claim/complete` and a failure state | Medium |
| **Storyboard validation** | Rules listed in the animation spec | Pure `validateStoryboard(script, catalogue)` policy — verify it is separate from rendering | Medium |
| **Post step may write a video brief instead of an article** | `docs/backlog.md` | The writer needs the invariant "`post.md` is always an article", even when the prompt mentions a video | High — a stated business rule not yet enforced |
| **Events** | None exist; state changes are log lines | Not needed; do not add speculatively | Low |

`PLANNED (spec: 2026-12-29-recent-jobs-watch-design.md)` Assumptions of Job Watch:
- `ASSUMED` The extension server, which has no user accounts, has one set of job watches for one user.
- `ASSUMED` A request with no `Origin` header can send false jobs. The fixed recipients limit the risk.

## C. Not modelled on purpose

Voice services and `llama-server`, Nitro proxy routes in `ui/`, WhatsApp feature surface not used by the bot
(polls, newsletters, labels — see `whatsap/docs/capabilities.md`).
In `generate-posts`: the one-off scripts and the provider wire formats (DashScope).
