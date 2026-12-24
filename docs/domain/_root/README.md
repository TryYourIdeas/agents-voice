# Domain model — agent-eco

Domain brief produced with the DDD skills (`ddd-base`). Status: **UNVALIDATED** — derived from the code, READMEs,
specs and the existing `whatsap-agent/docs/domain/`, not from a domain expert. Inferences are marked `ASSUMED` and
collected in [open-questions.md](open-questions.md).

`agent-eco` holds two projects (each has its own `.git`). They share no code, but they are **coupled at runtime**:
whatsap-agent's `post-writer` agent calls generate-posts over its HTTP API (`/api/v1/runs`, types `post-image` and
`post-animation`). Only the WhatsApp channel can reach it; the Chrome side panel cannot (see
[context-map.md](context-map.md)).

| Document | Content |
|---|---|
| [glossary.md](glossary.md) | Ubiquitous language of both domains, and terms that are easy to confuse across them |
| [context-map.md](context-map.md) | Bounded contexts of both projects and their external systems (mermaid) |
| [generate-posts.md](generate-posts.md) | Domain model of `generate-posts/`: aggregates, invariants, commands, events |
| [whatsap-agent.md](whatsap-agent.md) | Summary of the `whatsap-agent/` domain, pointing to its detailed model |
| [open-questions.md](open-questions.md) | Assumptions to confirm and places where code does not express the model |

## Step 0 — Subdomain classification

| Project | Subdomain | Class | Why | Treatment |
|---|---|---|---|---|
| generate-posts | **Content Production** (prompt → improved brief → post → humanized post → metadata → social post) | **Core** | The product's value is the quality and consistency of what is written; rules (word limits, humanizing, slug, ordering) change for editorial reasons | Full model: `ContentJob`, `Post`/`Tip`, policies |
| generate-posts | **Visual Selection** (which image-prompt skill(s), which image is featured) | **Core** | Editorial judgement encoded as skill roles/categories; "one skill in almost all cases, two only if the prompt asks" is a business rule | Model the selection policy and the `Skill` role/category language |
| generate-posts | **Animated Video Production** (script → voice → storyboard → validated render → sound) | **Core** | Narrative order, camera rules and scene catalogue are validated domain rules (design `2026-11-29-animated-video-pipeline-design.md`) | Full model: `VideoScript`, `Storyboard`, validation policies |
| generate-posts | **Publication** (draft article/tip on tryyourideas.com) | Supporting | Stable, shallow: always a **draft**, one upload then one create | Plain adapter module; keep the "draft only" invariant |
| generate-posts | **Prompt Queue** (`pending → in-progress → done`) | Supporting | Stable file-based workflow with one real rule: interrupted work is retried first | Plain module |
| generate-posts | Image/Video/Speech generation, chat model, S3 | Generic | Alibaba Model Studio, AWS S3 | Anti-corruption adapter; DashScope vocabulary stays in `image.js`, `video.js`, `s3.js` |
| whatsap-agent | Conversation, Agent Catalogue, Scheduled Tasks, Outbound Mail Approval, Memory & Compaction | **Core** | See [whatsap-agent.md](whatsap-agent.md) | Full model (already documented in detail) |
| whatsap-agent | Device Management, Run Observability & Replay, Browser Channel, Practice Library | Supporting | See [whatsap-agent.md](whatsap-agent.md) | Plain modules |
| whatsap-agent | Voice (STT/TTS), LLM serving, WhatsApp Web, Yahoo mail, Tavily | Generic | External | Adapter / ACL |

**Where DDD is deliberately not applied:** `generate-posts` one-off scripts (`generate-image.js`, `generate-video.js`,
`s3-upload.ts`, `list-models.ts`, `test-anthropic.ts`) are thin wrappers over a provider and stay as they are; the
voice services, `llama-server` and the Nuxt Nitro proxy routes in `whatsap-agent` are infrastructure.

## Restraint note

Both projects are scripts-and-files today (no aggregates in code). This model gives **names, boundaries and
invariants** to the logic that already exists. It does not call for a restructure: strangle by extracting pure
functions (slug, word limit, queue state, storyboard validation) when a feature touches them.
