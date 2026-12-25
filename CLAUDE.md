# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Documentation index

Start at `docs/index.md`.

## Architecture

Two Compose stacks. Run only one at a time.

- `docker-compose.yml` (speech): `tts`, `llama-server`, `ui`.
- `whatsap-llama-cpp-stt-tts-vision.yml` (WhatsApp, used by `start.sh`/`stop.sh`): `whatsap`,
  `ai-extension-server`, `ui`, `generate-posts`, `generation-mcp`, `lfm3-audio`, `kokoro-tts`, with the model on a host server (:1235).

Main parts:

- **`text-to-speech/`** — FastAPI service (port 3300) wrapping `Qwen3TTSModel` (Qwen3-TTS-12Hz-1.7B). Loads a `CustomVoice` model for preset speakers (`Vivian`, `Serena`, `Uncle_Fu`, `Dylan`, `Eric`, `Ryan`, `Aiden`, `Ono_Anna`, `Sohee`) and, when `QWEN_TTS_ENABLE_CLONE=true`, a second `Base` model used only for voice cloning. Cloned voices are persisted to `/voices` (`<id>.audio` + `<id>.json` with `ref_text`) and replayed through `create_voice_clone_prompt` on every startup (`_restore_voices`). Voice IDs are validated against `_VOICE_ID_RE` and cannot collide with preset speaker names.
- **`ui/`** — Nuxt 3 app (port 3000), SSR-enabled. `pages/index.vue` is a landing page linking to the tools, `pages/tts.vue` is the TTS/STT client UI (single file; `app.vue` is just `<NuxtPage />` plus base styles) and `pages/connect/*` is the WhatsApp device connect UI (device list, Add Device, QR pairing, Reconnect; proxies to the `whatsap` bot's internal API via `server/api/devices*`, writes `new-devices/<name>.md` via `server/api/new-device.post.ts`), `pages/share.vue` sends the bot's queued messages to multiple chats (`server/api/share/*` + `server/utils/share-proxy.ts`, which refuses other hosts and origins and adds `NUXT_OUTBOX_TOKEN`; Compose publishes the UI only on `127.0.0.1`, `UI_BIND_ADDRESS`; end-to-end: `npm run test:e2e`, `E2E_PORT` if 3100 is in use) and `pages/logs.vue` is a read-only viewer for the agent log SQLite DB (`server/api/logs/*` + `server/utils/agent-logs-db.ts`, opened read-only via `node:sqlite`, config `NUXT_AGENT_LOGS_DB`; tests with `npm test` in `ui/`). `server/api/*` are thin Nitro proxy handlers (`proxyRequest`) forwarding to the TTS/STT backends — the browser never talks to those services directly. Backend URLs come from `runtimeConfig.ttsUrl`/`sttUrl`/`qwenSttUrl`, overridable via `NUXT_TTS_URL`/`NUXT_STT_URL`/`NUXT_QWEN_STT_URL` env vars (mapped in `docker-compose.yml` for the `ui` service, or `TTS_URL`/`STT_URL`/`QWEN_STT_URL` for local `nuxt dev`). `pages/models/*` and `pages/replay/*` manage model configurations and log replays. The transcribe form on `/tts` is non-functional: its Whisper and Qwen3-ASR backends were removed (2026-12-21); `server/api/stt.post.ts` and `runtimeConfig.sttUrl`/`qwenSttUrl` are leftovers.
- **`generate-posts/`** — post, image and video pipeline with its own Nuxt UI (`generate-posts/ui`) and API (`/api/v1`), built as the `generate-posts` service. It has its own `package.json` (npm), `.env` and docs (`generate-posts/docs/index.md`).
- **`lib/storage/`** — file storage behind one interface: `/local/...` is disk, `/s3/...` is Amazon S3 (`STORAGE_S3_*`). The bot's file tools use it through `whatsap/lib/device-storage.ts` (device-scoped). Published to npm as `@jlabrada/storage`; the bot installs it from npm, so a change here reaches the bot only after a new version is published (see `lib/storage/README.md`) and `whatsap/package.json` uses it. Tests: `pnpm test` in `lib/storage/`.
- **`llama-server/`** — thin Dockerfile (base image `debian:trixie-slim`, needed for its GLIBC 2.38/OpenSSL 3.3 build) around a prebuilt `llama.cpp` `llama-server` binary. Its build context is the **repo root** (`context: .` in `docker-compose.yml`), because it packages three root-level artifacts that aren't inside `llama-server/` itself: the `llama/` directory (prebuilt `llama.cpp` binaries), `model-qwen3.5/` (the GGUF weights), and `start-llama-server.sh` (the CMD, run via `sh` since it has no shebang). The root `.dockerignore` excludes everything, then includes only what the `llama-server` (CPU and GPU), `whatsap` and `ai-extension-server` builds need. Serves an OpenAI/Ollama-compatible API on port 3350 (`/health`, `/v1/models`, etc.) — `llama-server/Dockerfile` is CPU-only; `Dockerfile.gpu` is the GPU variant.

The Python services share the same pattern: audio decode (arbitrary formats → mono float32 WAV via `ffmpeg` subprocess) → model inference in a `lifespan` context manager that populates a module-level `state` dict → `/health` reports readiness by checking `state`.

`models/` and `voices/` at the repo root are bind-mounted into containers to persist HF model weights and cloned-voice reference audio across runs — do not assume these are ephemeral.

**`whatsap/`** — a project of its own (`package.json`, README, `CLAUDE.md`; depends on `lib/langchain-agent-kit`), part of the WhatsApp stack. It's a WhatsApp bot (`whatsapp-web.js`) whose real entrypoint (`index.ts`) forwards `@ai`-prefixed chat messages to a LangChain agent backed by Anthropic's Messages API (`@langchain/anthropic`'s `ChatAnthropic`), with file/directory/bash tools and a progressive-disclosure "skills" system of its own (`whatsap/skills/`, distinct from Claude Code skills). Runs directly via Node's native TypeScript support (Node v26, no build step); requires `ANTHROPIC_API_KEY`/`ANTHROPIC_MODEL`. **`ai-extension/`** — Chrome side panel and its server (`ai-extension/CLAUDE.md`). See `whatsap/CLAUDE.md` and `whatsap/README.md` for full architecture and setup. Its web-search tool needs `TAVILY_API_KEY` set in `whatsap/.env` (see `whatsap/env.example`) — the key was previously hardcoded in source and should be rotated in the Tavily dashboard.

## Port range

Every port that a container listens on or publishes must be from 3000 to 3500. This applies to `ports:`,
`EXPOSE`, the server's listen port, healthchecks and service URLs, in every Compose file and Dockerfile.
The host model server on :1235 is not a container, so the rule does not apply to it.

Each port is a variable with a default. Set it in the root `.env` (see `.env.example`). Do not write a new port
number in a Compose file or Dockerfile without a variable.

| Variable | Default | Service |
|---|---|---|
| `UI_PORT` | 3000 | `ui` |
| `GENERATE_POSTS_PORT` | 3100 | `generate-posts` (host; inside its container it is 3000, set by that project) |
| `GENERATION_MCP_PORT` | 3120 | `generation-mcp` |
| `AI_EXTENSION_PORT` | 3200 | `ai-extension-server`; also built into the Chrome extension |
| `TTS_PORT` | 3300 | `tts` |
| `LFM3_PORT` | 3310 | `lfm3-audio` |
| `KOKORO_PORT` | 3320 | `kokoro-tts` |
| `LLAMA_SERVER_PORT` | 3350 | `llama-server` |
| `INTERNAL_API_PORT` | 3401 | `whatsap` internal API |
| `PLANTUML_PORT` | 3000 | `plantuml-renderer` (its own Compose file) |

## Commands

**Speech stack (Docker, requires NVIDIA GPU + nvidia-container-toolkit):**
```
docker compose up --build
```
Starts `tts` (:3300, cloning disabled), `llama-server` (:3350), and `ui` (:3000). `tts` has a 300s
healthcheck `start_period` because model loading is slow (`llama-server`'s is 60s).

**WhatsApp stack:** `./start.sh` (start the host model server on :1235 first), `./stop.sh` (also stops that server).

**GPU memory is the binding constraint**: `tts` uses ~3.5GB with cloning off. For voice cloning set
`QWEN_TTS_ENABLE_CLONE: "true"` in `docker-compose.yml`. See `docs/user-guides/config.md`.

**UI only, local dev:**
```
cd ui
npm install
npm run dev        # nuxt dev, needs TTS_URL if tts is not on localhost:3300
npm run build
npm run preview
```

**CPU-only image build** for any Python service (no GPU available):
```
docker build --build-arg TORCH_INDEX_URL=https://download.pytorch.org/whl/cpu -t <tag> ./text-to-speech
```

**Tests:** `npm test` in `ui/`, `ai-extension/extension/` and `generate-posts/`, `pnpm test` in `whatsap/` and `ai-extension/server/`.
The Python services have no tests. There is no linter or CI.

## Documentation

`docs/user-guides/` has end-user/operator docs: `config.md` (env vars, ports, volumes), `features.md`
(what each service/UI can do), `manual.md` (UI walkthrough), `api.md` (endpoint reference for the
`text-to-speech` service + the UI's proxy routes), and `api.yml` (OpenAPI 3.0 spec; paths are prefixed by service name,
e.g. `/text-to-speech/tts`; each operation pins its real `servers` entry),
and `troubleshooting.md` (host-level Docker/containerd/BuildKit and NVIDIA CDI issues seen when
building or running the stack — check this before re-diagnosing a build/GPU failure from scratch).
Keep these in sync when changing request/response shapes, env vars, or adding endpoints.

### Domain model (`docs/domain/`) — check it first, keep it up to date

`docs/domain/` is the domain model of the `whatsap/` bot, its browser channel and `generate-posts/`.

**Before adding a feature or changing domain behavior**, in this order and before designing or writing code:

1. **Check the domain model**: `README.md`, then `glossary.md` and the relevant parts of `context-map.md`,
   `model.md` and `open-questions.md`. Identify the bounded context, aggregate and invariants the feature
   touches. If it conflicts with the model, or needs an answer that is still an open question, ask.
2. **Use the Domain-Driven Design skills**: `ddd-base` for strategy and design (bounded contexts, aggregates,
   value objects, events, where logic belongs), and `ddd-deeper-insight` to find implicit concepts, place
   rules, and check names against the model. The placement rule and the "where DDD is deliberately not
   applied" list in `docs/domain/README.md` take precedence over the skills' default layouts.
3. **Name new concepts in the domain language first** (add them to `glossary.md`), then write the code.

**Update the docs in the same change/commit** as the code. A feature is not finished until they match.

**Writing a specification for a new feature** (including brainstorming and design with any skill, and specs
in `docs/superpowers/specs/`) follows the same rule, at spec time rather than waiting for the code:

1. **Read the domain model before drafting**, as in step 1 above, using the DDD skills from step 2.
2. **Write the spec in the domain language**, with a "Domain model" section naming the bounded context,
   aggregates, invariants, commands, events and new terms it affects (or saying that it affects none).
3. **Update `docs/domain/` together with the spec**, in the same change/commit, using the table below. Mark
   each addition or change `PLANNED (spec: <file name>)`. A planned change to an existing rule goes beside
   the current rule, which stays until the code changes. A spec is not finished, or ready for review, until
   this is done.
4. **When implementing**, make the docs match what was built and remove the `PLANNED` markers. If the spec is
   changed or dropped, update or remove its entries.

| When a change... | Update |
|---|---|
| adds, renames, removes or redefines a term or concept | `glossary.md` |
| adds or removes a bounded context, a relationship between contexts, or an external integration | `context-map.md` (table **and** mermaid diagram) |
| changes an invariant, policy, routing order, command, event, state or limit (TTL, size, retry count) | `model.md` |
| adds, removes or reclassifies a subdomain | `README.md` (classification table) |
| answers an open question, fixes a model/code gap, or raises a new assumption | `open-questions.md` |

**Name code after the problem space, not the solution space.** When generating code, take names for types,
functions, variables, events, files and tests from `glossary.md` and `model.md`:

- Say what something means in the domain (`PendingDraft`, `confirmDraft`, `ScheduledTask`, `isDue`), not
  how it is built (`MailQueueItem`, `handleYesRegex`, `CronJobData`).
- Use one term per concept, spelled as in the glossary. Don't introduce synonyms, and keep the meanings in
  "Terms that are easy to confuse" distinct.
- Avoid vague names such as `Manager`, `Helper`, `Processor`, `Data` or `Utils` for domain elements.
- Technical names belong in adapters and infrastructure; external vocabulary (e.g. `rawData`,
  `quotedStanzaID`) must not leak past the anti-corruption layers in `context-map.md`.
- This applies to new and modified code. Don't rename unrelated existing code unless asked.

**Writing the docs:**

- Unmarked content describes what the code does now. Anything specified but not yet built carries the
  `PLANNED` marker; implementation plans and design detail stay in `docs/superpowers/`.
- Use the glossary's terms in code and docs. Update file paths and line references cited by the docs when
  the code they point to moves.
- Mark inferences `ASSUMED` and add them to `open-questions.md`. Keep the `UNVALIDATED` status until the
  product owner confirms the content.
- Pure refactors, bug fixes that restore documented behavior, styling and infrastructure changes usually
  need no update. If the code and the docs already disagree, say so and fix the doc (or ask, if the code
  looks wrong).

## Key behaviors to preserve when editing

- `/tts` and `/voices/clone` (text-to-speech) and `/stt` (`lfm3-audio`) all decode uploaded audio through an `ffmpeg` subprocess before touching the model — any new audio-accepting endpoint should reuse that pattern rather than trusting/parsing raw uploads.
- Voice IDs must satisfy `_VOICE_ID_RE` (`^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$`) and cannot equal a preset speaker name — enforced both on clone and on `_restore_voices` startup replay.
- Nuxt server routes under `ui/server/api/` that forward to the TTS/STT backends are pure proxies (`proxyRequest`) — keep request/response streaming (multipart bodies, `audio/wav` content-type) intact rather than buffering, and don't add business logic there; it belongs in the FastAPI services.
