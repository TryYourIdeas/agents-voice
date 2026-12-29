# Domain model — agent-eco

Domain brief produced with the DDD skills (`ddd-base` for strategy, `ddd-deeper-insight` for placement and
language rules). Status: **UNVALIDATED** — derived from the code, `CLAUDE.md` files, ADRs and specs, not from a
domain expert. Assumptions are marked `ASSUMED` and collected in [open-questions.md](open-questions.md).

| Document | Content |
|---|---|
| [glossary.md](glossary.md) | Ubiquitous language: terms as the code and docs use them, and the terms that are easy to confuse |
| [context-map.md](context-map.md) | Bounded contexts and how they relate (mermaid) |
| [model.md](model.md) | Aggregates, invariants, commands and events per core context |
| [generate-posts.md](generate-posts.md) | Domain model of `generate-posts/`: aggregates, invariants, commands, events |
| [open-questions.md](open-questions.md) | Assumptions to confirm, and places where the code does not yet express the model |

## What the system is

A personal AI assistant reached through WhatsApp (and a Chrome side panel). A person writes `@ai ...` (or sends a
voice note) in a chat of a linked WhatsApp account; an agent answers using tools, skills and per-person memory. The
same agent also runs on a schedule and can draft e-mail that a human must confirm. A local voice/LLM stack
(TTS, STT, llama-server) and a log/replay UI support it.

A second pipeline, `generate-posts/`, writes articles, images and animated videos. It shares no code with the bot.
The bot calls it over HTTP (refer to [context-map.md](context-map.md)).

## Step 0 — Subdomain classification

| Subdomain | Class | Why | Treatment |
|---|---|---|---|
| **Conversation** (routing a message to the right agent, threads, sessions, owner-of-reply) | **Core** | Rules change for product reasons (who answers a reply, what `clear session` forgets); wrong routing is the main user-visible failure | Full model: explicit value objects and policies |
| **Agent Catalogue** (named agents, their tools/skills allow-lists, delegation, builder–coach pairs) | **Core** | This is what the product is differentiated by; allow-lists are the safety boundary | Full model: `AgentDefinition`, `Delegation` policy |
| **Scheduled Tasks** | **Core** | Real invariants (once vs recurring, archive on completion, per-task memory, destination chat) | Full model: `ScheduledTask` aggregate |
| **Outbound Mail Approval** | **Core** | Safety invariant: nothing is sent without a human `yes` matched in code | Full model: `PendingDraft` aggregate with TTL |
| **Outbound Sharing** | Supporting | Queue a message, and send it only when the user confirms in the web UI | `OutboundMessage` aggregate |
| **Memory & Compaction** | **Core** | What is remembered, for whom, and where it may be shown (never in groups or scheduled runs) | Full model: `ConversationMemory`, `UserFacts`, strategy port |
| **Device Management** (linked WhatsApp accounts, QR pairing) | Supporting | Stable, shallow lifecycle (`pending → connected → disconnected`) | Plain modules; keep the status registry |
| **Run Observability & Replay** (agent log, model configs, replay sandbox) | Supporting | Business-specific but not differentiating; rules are about isolation of side effects | Plain modules; one real invariant (replay never touches real side effects) |
| **Browser Channel** (Chrome side panel, form filling) | Supporting | Separate channel with a restricted agent profile | Own app; model only its restricted profile |
| **Practice Library** (saved stories and pitches per chat) | Supporting | Keep, list, read and delete graded stories and pitches; few, stable rules | Plain modules; pure rules apart from the file adapter |
| **Job Watch** (`PLANNED (spec: 2026-12-29-recent-jobs-watch-design.md)`) | Supporting | Check job list pages each day and announce new job postings; few rules | Pure rules apart from the store and the HTTP adapters |
| **Voice** (STT, TTS, voice cloning) | Generic | Solved problem wrapped around models | Adapter over the FastAPI services; do not model |
| **File storage** (local disk, Amazon S3) | Generic | Solved problem | Adapter `lib/storage`; do not model |
| **LLM serving, WhatsApp Web protocol, Yahoo IMAP/SMTP, Tavily search** | Generic | External | Anti-corruption layer; vocabulary must not leak |

### generate-posts

| Subdomain | Class | Why | Treatment |
|---|---|---|---|
| **Content Production** (prompt → improved brief → post → humanized post → metadata → social post) | **Core** | The product's value is the quality and consistency of what is written; rules (word limits, humanizing, slug, ordering) change for editorial reasons | Full model: `ContentJob`, `Post`/`Tip`, policies |
| **Visual Selection** (which image-prompt skill(s), which image is featured) | **Core** | Editorial judgement encoded as skill roles/categories; "one skill in almost all cases, two only if the prompt asks" is a business rule | Model the selection policy and the `Skill` role/category language |
| **Animated Video Production** (script → voice → storyboard → validated render → sound) | **Core** | Narrative order, camera rules and scene catalogue are validated domain rules (design `2026-11-29-animated-video-pipeline-design.md`) | Full model: `VideoScript`, `Storyboard`, validation policies |
| **Publication** (draft article/tip on tryyourideas.com) | Supporting | Stable, shallow: always a **draft**, one upload then one create | Plain adapter module; keep the "draft only" invariant |
| **Prompt Queue** (`pending → in-progress → done`) | Supporting | Stable file-based workflow with one real rule: interrupted work is retried first | Plain module |
| Image/Video/Speech generation, chat model, S3 | Generic | Alibaba Model Studio, AWS S3 | Anti-corruption adapter; DashScope vocabulary stays in `image.js`, `video.js`, `s3.js` |

`generate-posts` is scripts and files today. Its model gives names and invariants to the logic that exists. It does not
call for a restructure: extract pure functions when a feature touches them.

**Where DDD is deliberately not applied:** the `generate-posts` one-off scripts (`generate-image.js`, `generate-video.js`,
`s3-upload.ts`, `list-models.ts`, `test-anthropic.ts`); the voice services (`text-to-speech`, `lfm3-audio`, `kokoro-tts`) and `llama-server` are infrastructure with request/response
APIs; the Nuxt `ui/` Nitro routes are thin proxies (and the root `CLAUDE.md` forbids business logic there). The
device and log-viewer features are CRUD-like and stay CRUD.

## Placement rule (from `ddd-deeper-insight`, adapted)

The skill's `server/domain` / `shared/domain` layout is for Nuxt apps. The model lives in the **bot** (`whatsap/`,
plain Node + TypeScript, no Nuxt). The equivalent rule applies: domain code is framework-free (no
`whatsapp-web.js`, `langchain`, `node:fs`, `node:sqlite`, `imapflow`), takes time and configuration as arguments,
and is imported explicitly. Today most rules sit in `lib/*.ts` next to their file-system adapters — see
[open-questions.md](open-questions.md) for which are already pure.
