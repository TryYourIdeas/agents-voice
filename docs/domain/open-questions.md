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

## C. Not modelled on purpose

Voice services and `llama-server`, Nitro proxy routes in `ui/`, WhatsApp feature surface not used by the bot
(polls, newsletters, labels — see `whatsap/docs/capabilities.md`).
