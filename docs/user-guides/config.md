# Configuration guide

This guide gives the configuration of the two Docker Compose stacks.

| Stack | Compose file | Start | Stop |
|---|---|---|---|
| Speech | `docker-compose.yml` | `docker compose up --build` | `docker compose down` |
| WhatsApp | `whatsap-llama-cpp-stt-tts-vision.yml` | `./start.sh` | `./stop.sh` |

Run only one stack at a time, because they use the same ports.

You can change a port in the root `.env` file. `.env.example` lists the variables and their defaults. The port
numbers in this document are the defaults. Keep each port from 3000 to 3500. If you change `AI_EXTENSION_PORT`,
build the Chrome extension again.

## Speech stack

| Service | Host port | GPU | What it does |
|---|---|---|---|
| `tts` | 3300 | Yes (or a CPU build) | Text to speech |
| `ui` | 3000 | No | Web UI |
| `llama-server` | 3350 | No | Local model server |

The healthcheck of `tts` has a `start_period` of 300 s, because the first load of the model is slow.

### GPU memory

With voice clone off, `tts` uses approximately 3.5 GB of VRAM on an RTX 3060 (12 GB).

### Voice clone

`docker-compose.yml` sets `QWEN_TTS_ENABLE_CLONE: "false"`. To clone voices, `tts` must load a second model of
1.7B parameters.

1. Set `QWEN_TTS_ENABLE_CLONE` to `"true"` in `docker-compose.yml`.
2. Make sure that the GPU has sufficient free memory.
3. Run `docker compose up -d tts`.

## WhatsApp stack

The bot (`whatsap/`, refer to `whatsap/CLAUDE.md`) and its services. The Compose project name is
`agents-voice-whatsap-qwen4-35b-stt-kokoro-vision`.

| Service | Host port | GPU | What it does |
|---|---|---|---|
| `whatsap` | none | No | The bot. Its internal API (3401) is only on the Docker network |
| `ai-extension-server` | 3200 (`127.0.0.1` only) | No | Server of the Chrome extension |
| `ui` | 3000 | No | `/connect`, `/logs`, `/models` and `/replay` |
| `generate-posts` | 3100 (`127.0.0.1` only) | No | Post pipeline, built from `generate-posts/` |
| `generation-mcp` | 3120 (`127.0.0.1` only) | No | MCP server for single generations ([guide](../../generate-posts/docs/user-guides/mcp.md)) |
| `lfm3-audio` | 3310 | Yes | Speech to text for voice notes |
| `kokoro-tts` | 3320 | Yes | Spoken replies |

The reasoning and vision model is not a container. It is a server on the host, on port 1235.

### Before the first start

- Make a file `.env.whatsap-llama` in the repository root. It holds secrets such as `TAVILY_API_KEY`,
  `YAHOO_EMAIL` and `YAHOO_APP_PASSWORD`. Do not commit it.
- Set `GENERATE_POSTS_API_TOKEN`, `GENERATION_MCP_TOKEN` and, if necessary, `LLAMA_BIN_DIR` in `.env` (refer to `.env.example`).
- Put the settings of `generate-posts` in `generate-posts/.env` (refer to `generate-posts/README.md`).
- Start the model server on `0.0.0.0:1235`. `start.sh` does not start it.

`stop.sh` stops the containers and then a `llama-server` process that uses port `MODEL_PORT` (default `1235`).

### Model on the host

The Compose file sets `ANTHROPIC_BASE_URL`, `ANTHROPIC_MODEL` and `ANTHROPIC_API_KEY`. These values have priority
over `.env.whatsap-llama`. To change them, set these variables:

| Variable | Default |
|---|---|
| `QWEN_BASE_URL` | `http://host.docker.internal:1235` |
| `QWEN_MODEL` | `qwen/qwen4-35b-a3b` |
| `QWEN_VISION_MODEL` | `qwen/qwen4-35b-a3b` |
| `QWEN_API_KEY` | `not-needed` |

### Devices and private data

To connect a device, open `http://localhost:3000/connect` or read the QR code in the log of the bot (refer to
[`manual.md`](./manual.md#31-add-a-device)). The session stays in `./whatsap/devices/<name>/session`.

The session folder and `./whatsap/devices/<name>/logs.txt` contain private data. Do not commit them.

#### `whatsap` env vars

| Env var | Default | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | — (required) | API key, or a placeholder for a local model server |
| `ANTHROPIC_MODEL` | — (required) | Model id, for example `claude-sonnet-5` |
| `ANTHROPIC_BASE_URL` | unset (real Anthropic API) | Address of a local model server |
| `MAX_TOKENS` | unset (SDK default) | Caps every agent's response length (shared model instance) |
| `TAVILY_API_KEY` | — (required for `web_search`) | Backs the `web_search` tool used by several skills/agents |
| `STT_URL` | `http://localhost:3310` (the Compose file sets `http://lfm3-audio:3310`) | Speech-to-text service for voice notes |
| `STT_ALLOWED_CHATS` | `@jlabrada71` | Comma-separated chat display names (as shown by `@ai list channels`) whose voice notes are auto-transcribed and forwarded to the default agent |
| `PLANTUML_URL` | `http://localhost:3000` | Renderer for the `render_diagram` tool. The WhatsApp stack does not set it |
| `SCHEDULER_POLL_INTERVAL_MS` | `60000` | How often the scheduler checks for due scheduled tasks |
| `DEVICE_ONBOARDING_POLL_INTERVAL_MS` | `5000` | How often the onboarding poller checks `new-devices/` for pending device requests |
| `INTERNAL_API_PORT` | `3401` | Port for `whatsap`'s internal API, used by the `ui` (`/connect`) and by `ai-extension-server` |

#### `ui` env vars for `/connect` and `/logs`

| Env var (Docker / `NUXT_*`) | Env var (local `nuxt dev`) | Default | Purpose |
|---|---|---|---|
| `NUXT_WHATSAP_API_URL` | `WHATSAP_API_URL` | `http://localhost:3401` | Reaches `whatsap`'s internal API (Docker service DNS: `http://whatsap:3401`) |
| `NUXT_NEW_DEVICES_DIR` | `NEW_DEVICES_DIR` | `/data/new-devices` (Docker) / `../whatsap/new-devices` (local) | Shared drop directory with `whatsap`'s onboarding poller — see `whatsap/device-onboarding.ts` |
| `NUXT_AGENT_LOGS_DB` | `AGENT_LOGS_DB` | `/data/logs/agent-logs.db` (Docker) / `../logs/agent-logs.db` (local) | Agent log SQLite database shown by `/logs` (opened read-only) |
| `NUXT_MODEL_CONFIGS_DB` | `MODEL_CONFIGS_DB` | `/data/logs/model-configs.db` (Docker) / `../logs/model-configs.db` (local) | SQLite file holding the model configurations of `/models` (read-write; API keys stored in plain text, never sent to the browser) |

#### Send message to multiple channels

Set these variables in `.env`. The S3 settings of the bot are also necessary (refer to
[File storage](#file-storage-local-and-s3)).

| Variable | Default | Purpose |
|---|---|---|
| `OUTBOX_UI_TOKEN` | empty | Lets the web UI read and send the list. Without it, `/share` does not operate. Make one with `openssl rand -hex 32` |
| `OUTBOX_DIR` | `/s3/outbox` | Folder of the queued messages and their files |
| `OUTBOX_SEND_INTERVAL_MS` | `3000` | Pause between two recipients |
| `UI_BIND_ADDRESS` | `127.0.0.1` | Address where Compose publishes the web UI, in the two stacks |

The Compose file gives the token to the web UI as `NUXT_OUTBOX_TOKEN`.

> **CAUTION:** DO NOT CHANGE `UI_BIND_ADDRESS` TO A NETWORK ADDRESS. THE WEB UI HAS NO LOGIN.

The `/share` page accepts only requests for `localhost`, `127.0.0.1` or `[::1]`.

#### `plantuml-renderer` env vars

No stack starts this service at this time. Thus, `render_diagram` does not operate in the WhatsApp stack.

| Env var | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | HTTP port the service listens on |
| `PLANTUML_TIMEOUT_MS` | `10000` | Max time allowed for a single render before it's aborted |
| `MAX_DIAGRAM_SIZE` | `1048576` | Max accepted diagram source size, in bytes |
| `MAX_CONCURRENT_RENDERS` | `2` | Caps concurrent PlantUML/Java invocations |

See `plantuml-renderer/README.md` for the full API reference and its security model (read-only
filesystem, dropped capabilities, no shell invocation).

#### `llama-server` (speech stack)

`llama-server/Dockerfile` needs `llama/` and `model-qwen3.5/Qwen3.5-4B-UD-Q4_K_XL.gguf` (refer to the
[`README.md`](../../README.md#speech-stack)). The script `start-llama-server.sh` reads these variables.
`docker-compose.yml` does not set them, so the defaults apply.

| Env var | Default | Purpose |
|---|---|---|
| `CONTEXT_SIZE` | `40000` | Context window (prompt and output) |
| `MAX_TOKENS` | `-1` (no limit) | Maximum tokens for each reply |

## Persistent volumes

- **`./models`** — bind-mounted into `tts`, `lfm3-audio` and `kokoro-tts` at `/models` (`HF_HOME=/models` in each
  Dockerfile). Holds downloaded Hugging Face model weights so they aren't re-fetched on every container
  restart. Safe to delete to force a clean re-download; do **not** delete while a service is starting up.
- **`./voices`** — bind-mounted into `tts` at `/voices`. Holds cloned-voice reference audio and metadata
  (`<voice_id>.audio` + `<voice_id>.json`). These are replayed automatically through the clone model on
  every `tts` startup — deleting a pair here permanently removes that cloned voice.
- **`./whatsap/devices`** — bind-mounted into `whatsap` at `/app/devices`.
  Holds every device's WhatsApp session (`<name>/session`), scheduled tasks (`<name>/tasks`), memory,
  and raw event log (`<name>/logs.txt`) — deleting a device's `session/` forces a QR re-scan; deleting
  the whole directory removes the device (and its scheduled tasks) entirely. Treat as sensitive.
- **`./whatsap/new-devices`** — bind-mounted into both `whatsap` (`/app/new-devices`) and `ui`
  (`/data/new-devices`). A device request written here by the `ui`'s "Add Device" form is picked
  up by `whatsap`'s onboarding poller and turned into a running bot without a restart — see
  `whatsap/device-onboarding.ts`. Normally empty in steady state (pending files are deleted once
  onboarded).

### llama.cpp binaries for `lfm3-audio`

The image does not compile llama.cpp: it copies `llama-mtmd-cli` and `llama-tts` from a build on the host.

| Variable | Default | Meaning |
|---|---|---|
| `LLAMA_BIN_DIR` | `/mnt/sources/agents/inference/llama.cpp/build/bin` | Directory holding the two binaries. Set it in `.env` (see `.env.example`). |

The build must be llama.cpp b11960 or newer, with `GGML_CUDA=ON` (CUDA 13) and `BUILD_SHARED_LIBS=OFF`:

```bash
cmake -B build -DGGML_CUDA=ON -DBUILD_SHARED_LIBS=OFF -DCMAKE_BUILD_TYPE=Release
cmake --build build --target llama-mtmd-cli llama-tts -j
```

After updating llama.cpp, rebuild both targets and then the image
(`docker compose -f <compose file> build lfm3-audio`). A `GGML_NATIVE=ON` build is tied to the CPU it was built on.

### `whatsap` progress notice

| Variable | Default | Meaning |
|---|---|---|
| `THINKING_MESSAGE` | `thinking...` | Sent to the chat before every model call. Set it empty to turn it off. Set it in the compose stack's `env_file` (`.env.whatsap-llama`). |

## File storage (`/local` and `/s3`)

The agent's file tools keep files on local disk. A path that starts with `/s3/` is in Amazon S3. Each device has its
own area: `<prefix>/devices/<name>/`. `execute_bash`, diagrams and web search results use local disk only.

Set these variables in `.env.whatsap-llama` for the Compose stack, or in `whatsap/.env` without Docker.

| Variable | Use |
|---|---|
| `STORAGE_S3_BUCKET` | The bucket. If it is empty, `/s3` is not configured. |
| `STORAGE_S3_REGION` | The region of the bucket. |
| `STORAGE_S3_PREFIX` | Optional prefix of all keys. |
| `STORAGE_S3_ACCESS_KEY_ID`, `STORAGE_S3_SECRET_ACCESS_KEY` | Optional. Without them, the AWS default sign-in chain applies. |
| `STORAGE_S3_ENDPOINT` | Optional. The address of an S3-compatible test server. |

Prepare the bucket:

1. Make a bucket that is private. Block all public access. Do not use the bucket that serves public images.
2. Give the credentials only the permissions in this policy. Replace `BUCKET` and `PREFIX`. Without a prefix, use
   `arn:aws:s3:::BUCKET/*` and remove the `Condition`.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow", "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"], "Resource": "arn:aws:s3:::BUCKET/PREFIX/*" },
    { "Effect": "Allow", "Action": "s3:ListBucket", "Resource": "arn:aws:s3:::BUCKET",
      "Condition": { "StringLike": { "s3:prefix": "PREFIX/*" } } }
  ]
}
```

To test a real bucket, run `STORAGE_TEST_BUCKET=BUCKET pnpm test` in `lib/storage/`, with the variables above. The
test writes below `PREFIX/storage-test/`, where `PREFIX` is `STORAGE_S3_PREFIX`. Thus the policy of the application
is sufficient. The test removes its files when it stops.

**Limit:** the shell of `execute_bash` does not get the `STORAGE_S3_*` and `AWS_*` variables. This is not a full
barrier, because the shell runs as the same user as the bot. The IAM policy in step 2 limits the damage.

## `text-to-speech` (Qwen3-TTS)

| Env var | Default | Purpose |
|---|---|---|
| `QWEN_TTS_CUSTOM_MODEL` | `Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice` | Model used for the preset speakers. |
| `QWEN_TTS_BASE_MODEL` | `Qwen/Qwen3-TTS-12Hz-1.7B-Base` | Model used only for voice cloning. |
| `QWEN_TTS_DEVICE` | `cuda:0` (or `cpu` if no GPU) | Torch device for both models. |
| `QWEN_TTS_DTYPE` | `bfloat16` | One of `bfloat16`, `float16`, `float32`. |
| `QWEN_TTS_ATTN` | `sdpa` | Attention implementation, e.g. `flash_attention_2` if installed. |
| `QWEN_TTS_ENABLE_CLONE` | `true` (`false` in `docker-compose.yml`) | Set to `false` to skip loading the base/clone model entirely (saves ~half of `tts`'s VRAM). Refer to [Voice clone](#voice-clone). |
| `QWEN_TTS_VOICES_DIR` | `/voices` | Where cloned-voice audio/metadata are persisted. |
| `HUGGING_FACE_HUB_TOKEN` | unset | Needed only for gated/private models; set via `HF_TOKEN` in your shell and uncomment the line in `docker-compose.yml`. |

## `ui` (Nuxt 3)

The UI never talks to the backend services directly from the browser; its Nitro server proxies
requests server-side. Configure the backend URLs it proxies to:

| Env var (Docker / `NUXT_*`) | Env var (local `nuxt dev`) | Default | Points at |
|---|---|---|---|
| `NUXT_TTS_URL` | `TTS_URL` | `http://localhost:3300` | `text-to-speech` |

`docker-compose.yml` sets it to `http://tts:3300`. For local development outside Docker, set `TTS_URL`
in your shell (or a `.env` file consumed by `nuxt dev`) if `tts` is not at
`localhost:3300`.

## CPU-only builds

Every Python service's Dockerfile accepts a `TORCH_INDEX_URL` build arg to install CPU-only PyTorch
wheels instead of CUDA ones, for environments without an NVIDIA GPU:

```bash
docker build --build-arg TORCH_INDEX_URL=https://download.pytorch.org/whl/cpu -t <tag> ./text-to-speech
```

If you build CPU-only images, also remove or comment out the `deploy.resources.reservations.devices`
block for that service in `docker-compose.yml` (it requests `nvidia` GPU devices and will fail to start
without an `nvidia-container-toolkit` runtime).

## `ai-extension`

### `ai-extension/server` (`.env`)

**Text database ("Fill form").** In Docker, `./ai-extension/server/knowledge` on the host is mounted at
`/app/knowledge`. It holds personal data and is excluded from git and from the image. The container
runs as uid 1000; if your user has another uid, give that uid write access to the folder.

| Env var | Default | Purpose |
|---|---|---|
| `WHATSAP_API_URL` | `http://localhost:3401` | The bot's internal API, which answers chat and keeps the log; Compose sets `http://whatsap:3401` |
| `KNOWLEDGE_DIR` | `./knowledge` | Directory of the database (`index.md` + one file per note) |
| `MAX_FORM_HTML_CHARS` | `60000` | Page HTML beyond this is not sent to the model |
| `MAX_KNOWLEDGE_CHARS` | `40000` | Database text given to the model per form |
| `NUXT_ADD_DEBUG_LOGS` | — | `true` logs the model's replies (they can contain your data) |


| Env var | Default | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | — (required) | API key for the form and database steps |
| `ANTHROPIC_MODEL` | — (required) | Model for those steps. Chat uses the bot's model |
| `ANTHROPIC_BASE_URL` | unset (real Anthropic API) | A local Anthropic-compatible server, as in `whatsap/.env` |
| `MAX_TOKENS` | unset (SDK default) | Caps the model's response length |
| `EXTENSION_ID` | — (required) | The loaded extension's Chrome ID — restricts CORS to `chrome-extension://<id>` |
| `PORT` | `3200` | HTTP port the server listens on |
| `MAX_CONTEXT_CHARS` | `20000` | Longer attached page/selection text is truncated with a note |

**Bot settings for the side panel** (`whatsap`):

| Env var | Default | Purpose |
|---|---|---|
| `BROWSER_DEVICE` | `primary` | The device whose memory and files the side panel's agent reads |

### Job watches ("Get Recent Jobs")

In Docker, put these settings in `.env.whatsap-llama`. The bot and `ai-extension-server` read that file.

| Variable | Default | Read by | Purpose |
|---|---|---|---|
| `JOBS_ANNOUNCE_TOKEN` | none (required) | bot and server | A long random string. The bot refuses an announcement without it. |
| `JOBS_DEVICE` | none (required) | bot | The device that posts in the Jobs chat, for example `primary` |
| `JOBS_CHAT` | none (required) | bot | The exact name of the chat, or its id (ends with `@g.us`) |
| `JOBS_EMAIL_TO` | none (required) | bot | The address for the e-mail about new jobs |
| `JOBS_DB` | `./data/jobs.db` | server | The SQLite file with the job watches |
| `JOBS_CHECK_INTERVAL_MS` | `86400000` (one day) | server | The time between two good checks of a page |
| `JOBS_MODEL_REASONING` | `false` | server | `true` lets a local model reason when it makes a parsing recipe. It is slower and can fail. |

The bot sends the e-mail with `YAHOO_EMAIL` and `YAHOO_APP_PASSWORD`. In Docker, `./ai-extension/server/data` on the
host is mounted at `/app/data`. The user with id 1000 must be able to write in it.

If two chats have the name in `JOBS_CHAT`, the bot posts nothing. The server log gives the chat ids. Put the correct id
in `JOBS_CHAT`.

### Running `ai-extension/server` in Docker

The `ai-extension-server` service of the WhatsApp stack starts with `whatsap`, which answers its
chat. Port 3200 is published on `127.0.0.1` only: whoever reaches it talks to an agent that knows what the bot
saved about you.

```bash
docker compose -f whatsap-llama-cpp-stt-tts-vision.yml up -d --build whatsap ai-extension-server
```

### `ai-extension/extension`

`manifest.config.ts`'s `key` field pins the extension's ID across rebuilds — for unpacked
extensions Chrome derives the ID purely from this public key, no private key or signing
needed. The repo ships with a project-wide dev key already filled in, whose ID is always
`kbemgcmgfjcmpfhfcpfgfpanaommfgco` (matches the default `EXTENSION_ID` in
`ai-extension/server/.env.example`). To use your own instead:

```bash
openssl genrsa -out k.pem 2048
openssl rsa -in k.pem -pubout -outform DER | base64 -w0
```

Paste the output into `manifest.config.ts`'s `key` field, then update `EXTENSION_ID` in
`ai-extension/server/.env` to match (the ID is the first 16 bytes of the SHA-256 hash of the
DER public key, with each nibble mapped to a letter `a`–`p`).

## WhatsApp stack: audio, video and limits

- `lfm3-audio` (port 3310): LFM3-Audio-2B Q4_K_M, run through your llama.cpp build (refer to "llama.cpp binaries
  for `lfm3-audio`"). It serves `/stt` and `/tts` (JSON `{text, voice}` to 24 kHz WAV). Each request starts a new
  process, so each call has a model-load delay.
- `kokoro-tts` (port 3320): `hexgrad/Kokoro-82M` v1.0. It has the same `/tts` contract, and the stack uses it for
  spoken replies. `voice` is `female`, `male` or a Kokoro voice id. An unknown id gives status 400. Variables:
  `KOKORO_VOICE_FEMALE` (`af_heart`), `KOKORO_VOICE_MALE` (`am_michael`), `KOKORO_SPEED` (`1.0`), `KOKORO_DEVICE`
  (`cuda` or `cpu`, default automatic) and `KOKORO_TTS_MAX_CHARS` (`5000`). The bot does not send `language` at
  this time, so English voices read all replies.
- `VOICE_REPLY=true` with `TTS_URL`: the bot answers a voice note with a voice note. `TTS_VOICE` is `female` or
  `male`. The bot divides a long reply into parts of `TTS_CHUNK_CHARS` (default `1200`). It sends a reply of more
  than `TTS_MAX_TOTAL_CHARS` (default `6000`) as text.
- `TTS_URL` also gives the agent the `send_audio` tool, which makes audio only when you ask for it.
- `VIDEO_FRAMES=<n>` (maximum 16): the bot takes n frames from a video. If it is unset or 0, the bot ignores videos.
- `VISION_BASE_URL` and `VISION_MODEL`: turns with images use this model. If `VISION_BASE_URL` is unset, one model
  does all turns.
- `devices/<device>/message-owners.json` (whatsap, automatic, last 500 entries): which named agent wrote each message the bot sent, used to route replies back to that agent. Safe to delete; replies to older messages then go to the default agent.
- File tools and `execute_bash` share one root, the device folder `devices/<device>/`: use `tasks/x.md`; the full `devices/<device>/tasks/x.md` form is accepted too.
- `AGENT_RECURSION_LIMIT=60` (whatsap): max LangGraph steps per request (default 100). One tool call costs ~6 steps (tools node, model, plus a before/after node per logging middleware), so 60 allows about 10 tool calls; on hitting it the agent replies with a fallback message instead of looping.
- `AGENT_TIMEZONE=America/Sao_Paulo` (whatsap, optional): IANA timezone the agent reports as "now" (system prompt stamp and `get_current_datetime`). Falls back to `TZ`, then the system zone, then UTC. The tool also accepts a timezone argument for other zones.
- `SCHEDULED_RECURSION_LIMIT` (whatsap, optional): step limit for scheduled task runs; defaults to twice `AGENT_RECURSION_LIMIT` since they are batch jobs with no user waiting.
- Scheduled tasks run only while their device is connected. A run that fails with an error (for example, the model server is down) is tried again after 10 minutes until it succeeds.
- Scheduled tasks that hit the recursion limit are retried once after 10 minutes (the retry prompt says to check what is already saved and finish only the rest), then the chat is told and the task waits for its next scheduled time. The Compose file sets `AGENT_TIMEZONE` (default `America/Sao_Paulo`).
- The agent's `fetch_url` tool converts HTML pages to readable text (headings, list items, link targets; scripts/styles dropped) before applying its 50,000-character cap, so small local models can read news-style pages.

## Post writer (`post-writer` agent)

The agent calls the API of the `generate-posts` service. For more data, refer to `whatsap/docs/post-writer.md`.

| Variable | Default | Description |
|---|---|---|
| `GENERATE_POSTS_URL` | The Compose file sets `http://generate-posts:3000` | Address of the service |
| `GENERATE_POSTS_API_TOKEN` | — (required by the Compose file) | Bearer token for the bot and the service |
| `GENERATE_POSTS_TIMEOUT_MS` | `1500000` | Maximum time for one run |
| `GENERATE_POSTS_PROGRESS` | on | `false` stops the progress messages in the chat |

## Fetch URL guard

| Variable | Default | Description |
|---|---|---|
| `FETCH_URL_GUARD` | `true` | When not `false`, `fetch_url` only accepts URLs that appear in a user message or an earlier tool result (never URLs the model wrote itself) |

## Tool-call budget

| Variable | Default | Description |
|---|---|---|
| `TOOL_CALL_BUDGET` | 40% of `AGENT_RECURSION_LIMIT` (24 when it is 60) | Tool calls one chat request may make before the agent must answer with what it has |
| `SCHEDULED_TOOL_CALL_BUDGET` | 40% of `SCHEDULED_RECURSION_LIMIT` | Same, for scheduled tasks |


## Log replay (`whatsap` bot)

| Variable | Default | Purpose |
|---|---|---|
| `REASONING_MODEL_NAME` | `ANTHROPIC_MODEL` | Real model name written to each log row's **Reasoning Model** field. `ANTHROPIC_MODEL` is only a placeholder (`not-necessary`) when the agent talks to llama-server, so set this to the model llama-server actually serves. |
| `MODEL_CONFIGS_DB` | `../logs/model-configs.db` | Model configurations written by the UI's `/models` page; the bot reads the chosen one (model, base URL, API key) when a replay starts. In Docker both containers mount `./logs` at `/data/logs`. |

`model-configs.db` contains API keys in plain text, like `.env`: keep `logs/` git-ignored and private.

## Conversation compaction (`whatsap` bot)

Set in `whatsap/.env`.

| Variable | Default | Meaning |
| --- | --- | --- |
| `CONVERSATION_COMPACTION_STRATEGY` | `extract-notes` | Strategy name; `none` turns compaction off |
| `CONVERSATION_COMPACTION_TRIGGER` | `10` | Messages that start compaction |
| `CONVERSATION_COMPACTION_COUNT` | `5` | Oldest messages to compact, rounded up to whole exchanges |
