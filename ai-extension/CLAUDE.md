# CLAUDE.md

Guidance for Claude Code when working in `ai-extension/`.

## What this is

A Chrome (MV3) extension for chatting with an AI agent about the page you're browsing —
select text or grab the whole page and ask the agent to review, critique, or discuss it.
Two independent sub-projects:

- `server/` — a local Node/TypeScript Express server: chat goes to the WhatsApp bot's agent, form filling is
  handled here (see `server/CLAUDE.md`).
- `extension/` — a Vue 3 + Vite (`@crxjs/vite-plugin`) MV3 extension with a side-panel chat
  UI (see the design spec below for the full architecture).

Design spec: `docs/superpowers/specs/2026-09-19-ai-extension-design.md`.

## Job watches

The service worker (`extension/src/background/jobChecks.ts`) checks the watched job pages with `chrome.alarms`. The
server and the bot do the rest: see `docs/domain/model.md`, section 4d. The test `e2e/recent-jobs.spec.ts` starts its
own server with a false model and bot; its port must be free (`AI_EXTENSION_PORT` for the build and the test).

## Version of the extension

`npm run build` in `extension/` sets the version (`<major>.<minor>.<fix>`). Do not change it by hand.
`package.json` is the only place for the version; `manifest.config.ts` reads it.

On `main`, `scripts/release-version.sh` reads the commits that changed `extension/` since the last release:

| Commit prefix | Version part that increases |
|---|---|
| `breaking:` | `<major>` |
| `feat:`, `feature:` | `<minor>` |
| all others (`bugfix:`, `secfix:`, `refactor:`, `docs:`, `config:`) | `<fix>` |

It then runs `npm version`, commits on a new branch `release/extension-<version>`, moves the tag
`extension/current`, and pushes both. Merge that branch into `main`. Until you do, a build on `main` shows a
warning and does not change the version. On other branches the build does not
change the version. Use the correct prefix in each commit.

## Running the server

With Docker, from the repo root (chat needs the bot):

```bash
docker compose -f whatsap-llama-cpp-stt-tts-vision.yml up -d --build whatsap ai-extension-server
```

Without Docker: run the bot, then `cd ai-extension/server && pnpm install && cp .env.example .env && node index.ts`.

## Loading the extension

1. `cd ai-extension/extension && npm install && npm run build`.
2. Load `ai-extension/extension/dist` as an unpacked extension in `chrome://extensions`
   (Developer mode on). The extension's `manifest.config.ts` pins a dev `key`, so its ID is
   always `kbemgcmgfjcmpfhfcpfgfpanaommfgco` — no need to look it up after loading, and it
   matches the `EXTENSION_ID` set in `whatsap-llama-cpp-stt-tts-vision.yml`. Without Docker, set that
   value in `ai-extension/server/.env`.
3. Click the extension's toolbar icon to open the side panel and chat.

## Commands

- Server tests: `cd ai-extension/server && pnpm test`
- Extension unit/component tests: `cd ai-extension/extension && npm test`
- Extension E2E tests: `cd ai-extension/extension && npm run test:e2e` (requires the server
  running — Docker or bare-Node — and the extension built, per above)
- Server Docker image: `docker compose -f whatsap-llama-cpp-stt-tts-vision.yml build ai-extension-server`
