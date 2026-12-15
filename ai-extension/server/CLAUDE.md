# CLAUDE.md

Guidance for Claude Code when working in `ai-extension/server`.

## What this is

A local Express HTTP server wrapping a LangChain `createAgent` + `ChatAnthropic` agent —
the backend for the `ai-extension` Chrome extension's side-panel chat. Same agent shape as
`whatsap/agent.ts` (file/directory/bash tools, skill-middleware, `MemorySaver` checkpointer)
but its own independent `createAgent` instance. Its skill-middleware, frontmatter parsing,
and model-call logging now come from the shared `langchain-agent-kit` package
(`lib/langchain-agent-kit/`, also consumed by `whatsap`) rather than being separate
copies — see `docs/superpowers/specs/2026-09-22-langchain-agent-kit-extraction-design.md`.
The file/directory/bash tools themselves remain this project's own (see
`docs/superpowers/specs/2026-09-19-ai-extension-design.md` for the original
independent-copy rationale, which still applies to those).

## Commands

- Install: `(cd ../../lib/langchain-agent-kit && npm install && npm run build) && pnpm install` — the `langchain-agent-kit` build step is required — its `file:` dependency is packed by pnpm into `node_modules` as a real copy (not a symlink back to `lib/`), and Node's native TS type-stripping refuses to strip types for anything under `node_modules`, so the shared lib must already be compiled to `dist/*.js` before `pnpm install` packs it.
- Run: `node index.ts` (no build step, Node native TS execution)
- Test: `pnpm test` (`vitest run`) / `pnpm test:watch`
- Requires `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, and `EXTENSION_ID` set (see `.env.example`)
  — `index.ts` throws at startup if `EXTENSION_ID` is missing, `agent.ts` throws if
  `ANTHROPIC_MODEL` is missing. `TAVILY_API_KEY` is also required for the `web_search` tool,
  but isn't validated at startup — a missing key only surfaces as an error when the agent
  actually calls that tool.
- **No real Anthropic API key needed for local dev** — same pattern as `whatsap/.env`: set
  `ANTHROPIC_BASE_URL=http://localhost:5050` (the repo's local `llama-server`) plus
  placeholder `ANTHROPIC_API_KEY`/`ANTHROPIC_MODEL` values (e.g. `not-necessary`); the
  Anthropic SDK reads `ANTHROPIC_BASE_URL` from the environment on its own, so `agent.ts`
  needs no code change to point at it instead of the real API. See `.env.example`.
- **Docker**: `Dockerfile` builds this service for `docker-compose-whatsap.yml`'s
  `ai-extension-server`, which shares `.env.whatsap-llama` with `whatsap`/`llama-server` (so
  `ANTHROPIC_BASE_URL` there is already `http://llama-server:5050`, the Docker service DNS
  name — not `localhost`, since containers don't share a loopback). The build context is the
  repo root, not this directory (`context: .` in `docker-compose-whatsap.yml`), so the
  Dockerfile can also copy in `lib/langchain-agent-kit` (this project's `file:` dependency).
  Run: `docker compose -f docker-compose-whatsap.yml up -d llama-server ai-extension-server`.

## Architecture

- `agent.ts` — the LangChain agent: `ChatAnthropic` model, file/directory/bash tools, a
  Tavily-backed `web_search` tool, `createSkillMiddleware`/`createLogModelCallMiddleware`
  (from `langchain-agent-kit`), `MemorySaver` checkpointer keyed by the `threadId` the
  extension sends.
- `context.ts` — formats/truncates page-selection or full-page-text context (from the
  extension) into the block prepended to the user's message.
- `http.ts` — `createApp()` builds the Express app: CORS restricted to
  `chrome-extension://<EXTENSION_ID>`, `GET /health`, `POST /api/chat`, `POST /api/forms/analyze`,
  `POST /api/knowledge`.
- `knowledge.ts` — the "Fill form" text database (`KNOWLEDGE_DIR`, `index.md`); all file writes.
- `forms.ts` — the model steps (identify questions, pick files, answer, name notes). No tools: page
  HTML is untrusted.
- `model.ts` — the model client shared by `agent.ts` and `forms.ts`. Streamed text blocks are joined
  with no separator.
- `chat-log.ts` — records every exchange in the agent log database shared with `whatsap` (UI `/logs`),
  through `langchain-agent-kit`. `POST /api/chat/log` takes the exchanges the panel handles itself.
- `tools/*.tool.ts` — LangChain tools, paths resolved against this server's own working
  directory (not the whole repo).
- `skills/*/SKILL.md` — content for the shared `createSkillMiddleware`'s (from
  `langchain-agent-kit`) progressive-disclosure skill system.

## Security note

This server has file/bash tool access and is reachable over localhost HTTP. It is guarded
only by the `Origin` CORS check (no auth token) — acceptable for a single local user, per
the design spec's explicit risk tradeoff. Do not expose this port beyond localhost.
