# Domain model — whatsap-agent

Domain brief produced with the DDD skills (`ddd-base` for strategy, `ddd-deeper-insight` for placement and
language rules). Status: **UNVALIDATED** — derived from the code, `CLAUDE.md` files, ADRs and specs, not from a
domain expert. Assumptions are marked `ASSUMED` and collected in [open-questions.md](open-questions.md).

| Document | Content |
|---|---|
| [glossary.md](glossary.md) | Ubiquitous language: terms as the code and docs use them, and the terms that are easy to confuse |
| [context-map.md](context-map.md) | Bounded contexts and how they relate (mermaid) |
| [model.md](model.md) | Aggregates, invariants, commands and events per core context |
| [open-questions.md](open-questions.md) | Assumptions to confirm, and places where the code does not yet express the model |

## What the system is

A personal AI assistant reached through WhatsApp (and a Chrome side panel). A person writes `@ai ...` (or sends a
voice note) in a chat of a linked WhatsApp account; an agent answers using tools, skills and per-person memory. The
same agent also runs on a schedule and can draft e-mail that a human must confirm. A local voice/LLM stack
(TTS, STT, llama-server) and a log/replay UI support it.

## Step 0 — Subdomain classification

| Subdomain | Class | Why | Treatment |
|---|---|---|---|
| **Conversation** (routing a message to the right agent, threads, sessions, owner-of-reply) | **Core** | Rules change for product reasons (who answers a reply, what `clear session` forgets); wrong routing is the main user-visible failure | Full model: explicit value objects and policies |
| **Agent Catalogue** (named agents, their tools/skills allow-lists, delegation, builder–coach pairs) | **Core** | This is what the product is differentiated by; allow-lists are the safety boundary | Full model: `AgentDefinition`, `Delegation` policy |
| **Scheduled Tasks** | **Core** | Real invariants (once vs recurring, archive on completion, per-task memory, destination chat) | Full model: `ScheduledTask` aggregate |
| **Outbound Mail Approval** | **Core** | Safety invariant: nothing is sent without a human `yes` matched in code | Full model: `PendingDraft` aggregate with TTL |
| **Memory & Compaction** | **Core** | What is remembered, for whom, and where it may be shown (never in groups or scheduled runs) | Full model: `ConversationMemory`, `UserFacts`, strategy port |
| **Device Management** (linked WhatsApp accounts, QR pairing) | Supporting | Stable, shallow lifecycle (`pending → connected → disconnected`) | Plain modules; keep the status registry |
| **Run Observability & Replay** (agent log, model configs, replay sandbox) | Supporting | Business-specific but not differentiating; rules are about isolation of side effects | Plain modules; one real invariant (replay never touches real side effects) |
| **Browser Channel** (Chrome side panel, form filling) | Supporting | Separate channel with a restricted agent profile | Own app; model only its restricted profile |
| **Practice Library** (saved stories and pitches per chat) | Supporting | Keep, list, read and delete graded stories and pitches; few, stable rules | Plain modules; pure rules apart from the file adapter |
| **Voice** (STT, TTS, voice cloning) | Generic | Solved problem wrapped around models | Adapter over the FastAPI services; do not model |
| **File storage** (local disk, Amazon S3) | Generic | `PLANNED (spec: 2026-12-22-file-storage-design.md)` Solved problem | Adapter `lib/storage`; do not model |
| **LLM serving, WhatsApp Web protocol, Yahoo IMAP/SMTP, Tavily search** | Generic | External | Anti-corruption layer; vocabulary must not leak |

**Where DDD is deliberately not applied:** the voice services (`text-to-speech`, `lfm3-audio`, `kokoro-tts`) and `llama-server` are infrastructure with request/response
APIs; the Nuxt `ui/` Nitro routes are thin proxies (and the root `CLAUDE.md` forbids business logic there). The
device and log-viewer features are CRUD-like and stay CRUD.

## Placement rule (from `ddd-deeper-insight`, adapted)

The skill's `server/domain` / `shared/domain` layout is for Nuxt apps. The model lives in the **bot** (`whatsap/`,
plain Node + TypeScript, no Nuxt). The equivalent rule applies: domain code is framework-free (no
`whatsapp-web.js`, `langchain`, `node:fs`, `node:sqlite`, `imapflow`), takes time and configuration as arguments,
and is imported explicitly. Today most rules sit in `lib/*.ts` next to their file-system adapters — see
[open-questions.md](open-questions.md) for which are already pure.
