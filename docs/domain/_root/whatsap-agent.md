# Domain model — whatsap-agent (summary)

Status: **UNVALIDATED**. The authoritative, detailed model lives in the project itself and is kept up to date with
its code (see its `CLAUDE.md`). This page is a summary so the ecosystem reads in one place; **edit the project's
docs, not this page, when behaviour changes.**

| Detailed document | Content |
|---|---|
| [`whatsap-agent/docs/domain/README.md`](../../whatsap-agent/docs/domain/README.md) | Classification and placement rule |
| [`…/glossary.md`](../../whatsap-agent/docs/domain/glossary.md) | Ubiquitous language |
| [`…/context-map.md`](../../whatsap-agent/docs/domain/context-map.md) | Contexts and relationships |
| [`…/model.md`](../../whatsap-agent/docs/domain/model.md) | Aggregates, invariants, commands, events |
| [`…/open-questions.md`](../../whatsap-agent/docs/domain/open-questions.md) | Assumptions and gaps |

## What it is

A personal AI assistant reached through WhatsApp (and a Chrome side panel). A person writes `@ai …` (or sends a voice
note); an agent answers with tools, skills and per-person memory. The same agent runs on a schedule and can draft e-mail
that a human must confirm.

## Bounded contexts

| Context | Class | Key aggregate | Headline invariants |
|---|---|---|---|
| Conversation | Core | `Thread` | Thread id carries its device prefix; a scheduled run has no current chat; `clear session` resets every agent's thread of the chat. A message routes: pending mail confirmation → voice → `@ai` command → owner of the quoted message → default agent. |
| Agent Catalogue | Core | `AgentDefinition` | Only the default agent delegates (no loops); named-only tools reach only agents that list them; builder↔coach review ≤ 3 times, stop at score ≥ 8, save the best. |
| Scheduled Tasks | Core | `ScheduledTask` | `once` ⇒ ISO datetime, `recurring` ⇒ cron; a one-off is archived after its run; runs use an isolated thread and receive no user facts. |
| Outbound Mail Approval | Core | `PendingDraft` | The agent can only queue; only a human `yes`, matched in code, sends; one draft per chat; expires after 15 min. |
| Memory & Compaction | Core | `UserFacts`, `ConversationNotes` | Save before remove; append-only; facts never shown in groups or scheduled runs. |
| Device Management, Practice Library, Run Observability & Replay, Browser Channel | Supporting | — | A replay can never reach a real side effect; practice pieces never overwrite. |
| Voice, LLM serving, WhatsApp Web, Yahoo, Tavily | Generic | — | Behind anti-corruption layers. |

## Safety rules worth remembering

1. Nothing is sent without a human confirmation matched in code, never by the model.
2. Everything is partitioned per device on disk — the multi-tenancy boundary.
3. User facts never leak into groups or scheduled runs.
4. Replays run only against mock tools in an in-memory sandbox.
5. A post or animation from the Chrome panel starts only when the user presses Confirm; the agent can only propose.
