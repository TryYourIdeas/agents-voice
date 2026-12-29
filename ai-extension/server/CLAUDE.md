# CLAUDE.md

Guidance for Claude Code when working in `ai-extension/server`.

## What this is

A local Express server behind the `ai-extension` Chrome extension. It has no agent of its own: chat is answered by
the WhatsApp bot's agent through the bot's internal API (`whatsap/browser-agent.ts`). Here live the "Fill form"
steps and their text database.

## Commands

- Install: `pnpm install`
- Run: `node index.ts` (Node runs the TypeScript directly: no syntax that needs compiling, such as parameter
  properties; `npx tsc` checks this)
- Test: `pnpm test`
- Env: `.env.example`. `EXTENSION_ID` is required; `ANTHROPIC_*` serve the form steps; `WHATSAP_API_URL` points at
  the bot, which must be running for chat.
- Docker: the `ai-extension-server` service in the repo root's `whatsap-*` compose files (`context: .`).

## Architecture

- `http.ts` — CORS restricted to `chrome-extension://<EXTENSION_ID>`; `GET /health`, `POST /api/chat`,
  `POST /api/forms/analyze`, `POST /api/forms/draft`, `POST /api/knowledge`, `POST /api/chat/log`, and `POST /api/post/{state,confirm,discard}` (carry the user's Confirm of a proposed post to the bot).
- `whatsap.ts` — client of the bot: chat, and the agent log (which the bot keeps).
- `context.ts` — formats/truncates the attached page or selection text.
- `knowledge.ts` — the text database (`KNOWLEDGE_DIR`, `index.md`); all file writes.
- `forms.ts` — the model steps (identify questions, pick files, answer, name notes). No tools: page HTML is
  untrusted.
- `job-*.ts` — the job watches ("Get Recent Jobs"): `job-learn.ts` asks the model for a selector recipe,
  `job-recipe.ts` applies it with cheerio, `job-check.ts` checks a page and asks the bot to announce, `job-store.ts`
  is SQLite (`JOBS_DB`, `data/`), `job-routes.ts` the routes. A recipe is data: never run code from a model or a page.
- `model.ts` — the model client. Streamed text blocks are joined with no separator.

## Security note

Guarded only by the `Origin` check (no token), and `/api/chat` reaches an agent that knows what the bot saved
about the user. Keep the port on localhost.
