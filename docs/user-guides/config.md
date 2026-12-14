# Configuration Guide

This guide covers configuring the four services in the stack: `text-to-speech`, `whisper-speech-to-text`,
`qwen-speech-to-text`, and `ui`. All services are wired together in `docker-compose.yml` at the repo root.

## Running the stack

```bash
docker compose up --build
```

| Service      | Container port | Host port | Requires GPU | Started by default |
|--------------|-----------------|-----------|--------------|---------------------|
| `tts`        | 8000            | 8000      | Yes (or CPU build) | Yes |
| `qwen-stt`   | 8002            | 8002      | Yes (or CPU build) | Yes |
| `stt`        | 8001            | 8001      | Yes (or CPU build) | No — opt-in (`whisper` profile) |
| `ui`         | 3000            | 3000      | No | Yes |

Each Python service's healthcheck has a 300s `start_period` because loading model weights on first
boot (or on a cold Hugging Face cache) is slow.

### GPU memory budget (`stt` is opt-in)

On a 12GB-class GPU, `tts` + `stt` + `qwen-stt` running simultaneously **do not fit** — even with
voice cloning disabled (see below), the combined model weights leave no room for inference activations
and typically OOM at startup (`torch.OutOfMemoryError`). Observed footprints on an RTX 3060 (12GB):

| Service | VRAM |
|---|---|
| `tts` (CustomVoice only, cloning disabled) | ~3.5 GB |
| `qwen-stt` (Qwen3-ASR-1.7B) | ~4.6 GB |
| `stt` (Whisper large-v3-turbo, fp16) | ~1.8 GB |

Because of this, `stt` (Whisper) is defined with `profiles: ["whisper"]` in `docker-compose.yml` and is
**not** started by `docker compose up` by default — the default pairing is `tts` + `qwen-stt` + `ui`,
which fits comfortably. To use Whisper instead of/alongside Qwen3-ASR:

```bash
# Stop qwen-stt first to free its VRAM, then start stt explicitly:
docker compose stop qwen-stt
docker compose --profile whisper up -d stt
```

If your GPU has more VRAM (16GB+), you can likely run all three at once — just start `stt` with
`--profile whisper` alongside the default services and watch `nvidia-smi` for headroom.

### Voice-cloning stack (`docker-compose-clone.yml`)

Voice cloning (`QWEN_TTS_ENABLE_CLONE=true`) needs `tts` to load a second ~1.7B model, which on a
12GB-class GPU leaves no room for any STT service. `docker-compose-clone.yml` is an alternative,
standalone compose file for this case: it runs **only `tts` (cloning enabled) and `ui`** — both STT
services are omitted entirely.

```bash
docker compose -f docker-compose-clone.yml up --build
```

It declares its own Compose project (`name: agents-voice-clone`), so it won't collide with containers
from the default `docker-compose.yml` — but on a single GPU you still can't run both stacks at the same
time; stop one (`docker compose down` / `docker compose -f docker-compose-clone.yml down`) before
starting the other. In this stack the transcribe form in the UI has nothing to talk to (both STT URLs
are left at their unreachable defaults on purpose) — it's for synthesis and cloning only.

### WhatsApp bot stack (`docker-compose-whatsap.yml`)

`whatsap/` (see `whatsap/CLAUDE.md`) is a separate, self-contained project — a WhatsApp bot bridging to
a LangChain/Anthropic agent — unrelated to the four voice-AI services above. `docker-compose-whatsap.yml`
runs it and its supporting services, without building or starting `tts`/`stt`/`qwen-stt`/`ui`:

```bash
docker compose -f docker-compose-whatsap.yml up --build
```

It declares its own Compose project (`name: agents-voice-whatsap`), so it won't collide with containers
from the default `docker-compose.yml`.

| Service | Container port | Host port | Requires GPU | What it does |
|---|---|---|---|---|
| `whatsap` | — | — | No | The bot itself — no HTTP port, connects out to WhatsApp Web |
| `ai-extension-server` | 4100 | 4100 | No | Backend for the `ai-extension` Chrome extension (see below) |
| `ui` (whatsap stacks) | 3000 | 3000 | No | Web UI: `/connect` adds WhatsApp devices and scans QR codes, `/logs` reviews the agent log database |
| `llama-server` | 5050 | 5050 | Yes (GPU build) | Local OpenAI/Ollama-compatible inference, used as a free Anthropic-API stand-in |
| `stt` | 8001 | 8001 | Yes | Whisper STT — transcribes voice notes sent to allow-listed chats |
| `plantuml-renderer` | 3000 | 3001 | No | Renders PlantUML diagrams for the `system-design-coach` agent's `render_diagram` tool |

**Environment:** the `whatsap`, `ai-extension-server`, and `llama-server` services load
`.env.whatsap-llama` (repo root, next to the compose file) via `env_file` — set `ANTHROPIC_API_KEY`,
`ANTHROPIC_MODEL`, `ANTHROPIC_BASE_URL`, `MAX_TOKENS`, and `TAVILY_API_KEY` there (see the `whatsap`
and `ai-extension` env var tables below for what each does). It's `.gitignore`-worthy (contains
secrets) and not committed; create it yourself before first run.

**First run needs a way to scan each device's WhatsApp Web QR code** — either watch the foreground
logs (QR printed via `qrcode-terminal`, prefixed with the device name) or use the `ui` web UI's `/connect` page
at `http://localhost:3003` (see [`manual.md`](./manual.md#managing-whatsapp-devices) for the full
walkthrough):

```bash
docker compose -f docker-compose-whatsap.yml up --build
# watch the foreground logs for each device's QR code, or open
# http://localhost:3003 and scan it there
```

Once authenticated, each device's session persists in `./whatsap/devices/<name>/session`
(bind-mounted into the container via the shared `./whatsap/devices` volume) — subsequent `up` runs
don't need a re-scan. `./whatsap/devices/<name>/logs.txt` likewise accumulates every raw WhatsApp
event; both contain sensitive data (session credentials, message bodies) — treat them accordingly,
and don't commit them.

To run only `whatsap` without rebuilding/restarting the other services:

```bash
docker compose -f docker-compose-whatsap.yml up --build whatsap
```

To stop the stack:

```bash
docker compose -f docker-compose-whatsap.yml down
```

#### `whatsap` env vars

| Env var | Default | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | — (required) | Anthropic API key, or a placeholder when `ANTHROPIC_BASE_URL` points at `llama-server` |
| `ANTHROPIC_MODEL` | — (required) | Model id, e.g. `claude-sonnet-5`, or a placeholder when using `llama-server` |
| `ANTHROPIC_BASE_URL` | unset (real Anthropic API) | Set to `http://llama-server:5050` (Docker) / `http://localhost:5050` (bare Node) to use the local model instead |
| `MAX_TOKENS` | unset (SDK default) | Caps every agent's response length (shared model instance) |
| `TAVILY_API_KEY` | — (required for `web_search`) | Backs the `web_search` tool used by several skills/agents |
| `STT_URL` | `http://localhost:8001` (`http://stt:8001` in Docker) | Whisper STT backend used to transcribe voice notes |
| `STT_ALLOWED_CHATS` | `@jlabrada71` | Comma-separated chat display names (as shown by `@ai list channels`) whose voice notes are auto-transcribed and forwarded to the default agent |
| `PLANTUML_URL` | `http://localhost:3000` (`http://plantuml-renderer:3000` in Docker) | Backend for the `render_diagram` tool |
| `SCHEDULER_POLL_INTERVAL_MS` | `60000` | How often the scheduler checks for due scheduled tasks |
| `DEVICE_ONBOARDING_POLL_INTERVAL_MS` | `5000` | How often the onboarding poller checks `new-devices/` for pending device requests |
| `INTERNAL_API_PORT` | `4001` | Port for `whatsap`'s internal API, used by the `ui` (`/connect`) to list/create devices |

#### `ui` env vars for `/connect` and `/logs`

| Env var (Docker / `NUXT_*`) | Env var (local `nuxt dev`) | Default | Purpose |
|---|---|---|---|
| `NUXT_WHATSAP_API_URL` | `WHATSAP_API_URL` | `http://localhost:4001` | Reaches `whatsap`'s internal API (Docker service DNS: `http://whatsap:4001`) |
| `NUXT_NEW_DEVICES_DIR` | `NEW_DEVICES_DIR` | `/data/new-devices` (Docker) / `../whatsap/new-devices` (local) | Shared drop directory with `whatsap`'s onboarding poller — see `whatsap/device-onboarding.ts` |
| `NUXT_AGENT_LOGS_DB` | `AGENT_LOGS_DB` | `/data/logs/agent-logs.db` (Docker) / `../logs/agent-logs.db` (local) | Agent log SQLite database shown by `/logs` (opened read-only) |
| `NUXT_MODEL_CONFIGS_DB` | `MODEL_CONFIGS_DB` | `/data/logs/model-configs.db` (Docker) / `../logs/model-configs.db` (local) | SQLite file holding the model configurations of `/models` (read-write; API keys stored in plain text, never sent to the browser) |

#### `plantuml-renderer` env vars

| Env var | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | HTTP port the service listens on |
| `PLANTUML_TIMEOUT_MS` | `10000` | Max time allowed for a single render before it's aborted |
| `MAX_DIAGRAM_SIZE` | `1048576` | Max accepted diagram source size, in bytes |
| `MAX_CONCURRENT_RENDERS` | `2` | Caps concurrent PlantUML/Java invocations |

See `plantuml-renderer/README.md` for the full API reference and its security model (read-only
filesystem, dropped capabilities, no shell invocation).

#### `llama-server` env vars

| Env var | Default | Purpose |
|---|---|---|
| `CONTEXT_SIZE` | `40000` (hardcoded fallback in the start scripts) | `llama-server`'s `-c`/`--ctx-size` — total context window (prompt + output combined); raise with care, KV cache size scales with it |
| `MAX_TOKENS` | unset | Passed through as `-n` (max tokens generated per response) — shared with `whatsap`'s own `MAX_TOKENS` via the same `.env.whatsap-llama` |

Serves a Qwen3.5-4B GGUF at `model-qwen3.5/Qwen3.5-4B-UD-Q4_K_XL.gguf` (see the repo root
`README.md` for how to obtain it and build the matching `llama-server` binary) on port `5050`, an
OpenAI/Ollama-compatible API. `docker-compose-whatsap.yml` builds it from
`llama-server/Dockerfile.gpu` (needs the GPU `llama-gpu/` binary); the root `docker-compose.yml`
instead uses the CPU-only `llama-server/Dockerfile` (needs `llama/`).

## Persistent volumes

- **`./models`** — bind-mounted into `tts`, `stt`, and `qwen-stt` at `/models` (`HF_HOME=/models` in each
  Dockerfile). Holds downloaded Hugging Face model weights so they aren't re-fetched on every container
  restart. Safe to delete to force a clean re-download; do **not** delete while a service is starting up.
- **`./voices`** — bind-mounted into `tts` at `/voices`. Holds cloned-voice reference audio and metadata
  (`<voice_id>.audio` + `<voice_id>.json`). These are replayed automatically through the clone model on
  every `tts` startup — deleting a pair here permanently removes that cloned voice.
- **`./whatsap/devices`** — bind-mounted into `whatsap` at `/app/devices` (`docker-compose-whatsap.yml`).
  Holds every device's WhatsApp session (`<name>/session`), scheduled tasks (`<name>/tasks`), memory,
  and raw event log (`<name>/logs.txt`) — deleting a device's `session/` forces a QR re-scan; deleting
  the whole directory removes the device (and its scheduled tasks) entirely. Treat as sensitive.
- **`./whatsap/new-devices`** — bind-mounted into both `whatsap` (`/app/new-devices`) and `ui`
  (`/data/new-devices`). A device request written here by the `ui`'s "Add Device" form is picked
  up by `whatsap`'s onboarding poller and turned into a running bot without a restart — see
  `whatsap/device-onboarding.ts`. Normally empty in steady state (pending files are deleted once
  onboarded).

### WhatsApp stacks on a host model server (Qwen 3.6 / Qwen4)

These run reasoning and vision on a model server on the host, port 1235, with `lfm3-audio` for speech-to-text
and `kokoro-tts` for spoken replies. `start.sh` runs `/mnt/data/llms/start-server.sh` (llama.cpp `llama-server`,
outside this repository) in the background, waits until its `/health` answers 200 and then starts the stack; if a
server already answers on the port it is reused. `stop.sh` stops the containers and then that server.

| Variable | Default | Meaning |
|---|---|---|
| `MODEL_PORT` | `1235` | Port to wait on and to stop. It does not change the port the server script or the containers use. |
| `MODEL_START_SCRIPT` | `/mnt/data/llms/start-server.sh` | Script that runs `llama-server`. |
| `MODEL_LOG` | `logs/llama-server.log` | Server output; overwritten on each start. |
| `MODEL_WAIT_SECONDS` | `900` | How long to wait for the model to load. |

Set them in the shell (`MODEL_WAIT_SECONDS=1800 ./start.sh`).

| Compose file | Default model |
|---|---|
| `whatsap-qwen3.6-stt-tts-vision-compose.yml` | `qwen/qwen3.6-35b-a3b` |
| `whatsap-qwen4-35b-stt-tts-vision-compose.yml` (used by `start.sh`/`stop.sh`) | `qwen/qwen4-35b-a3b` |

`QWEN_MODEL`, `QWEN_VISION_MODEL`, `QWEN_BASE_URL` and `QWEN_API_KEY` override the defaults in either file.
Run only one stack at a time: they share host ports and the `whatsap/devices` sessions.

### llama.cpp binaries for `lfm3-audio`

The image does not compile llama.cpp: it copies `llama-mtmd-cli` and `llama-tts` from a build on the host.

| Variable | Default | Meaning |
|---|---|---|
| `LLAMA_BIN_DIR` | `/mnt/data/llms/llama.cpp/build/bin` | Directory holding the two binaries. Set it in `.env` (see `.env.example`). |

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

## `text-to-speech` (Qwen3-TTS)

| Env var | Default | Purpose |
|---|---|---|
| `QWEN_TTS_CUSTOM_MODEL` | `Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice` | Model used for the preset speakers. |
| `QWEN_TTS_BASE_MODEL` | `Qwen/Qwen3-TTS-12Hz-1.7B-Base` | Model used only for voice cloning. |
| `QWEN_TTS_DEVICE` | `cuda:0` (or `cpu` if no GPU) | Torch device for both models. |
| `QWEN_TTS_DTYPE` | `bfloat16` | One of `bfloat16`, `float16`, `float32`. |
| `QWEN_TTS_ATTN` | `sdpa` | Attention implementation, e.g. `flash_attention_2` if installed. |
| `QWEN_TTS_ENABLE_CLONE` | `true` (`false` in `docker-compose.yml`) | Set to `false` to skip loading the base/clone model entirely (saves ~half of `tts`'s VRAM). Disabled by default in this repo's `docker-compose.yml` to make room for `qwen-stt` — see the GPU memory budget above. |
| `QWEN_TTS_VOICES_DIR` | `/voices` | Where cloned-voice audio/metadata are persisted. |
| `HUGGING_FACE_HUB_TOKEN` | unset | Needed only for gated/private models; set via `HF_TOKEN` in your shell and uncomment the line in `docker-compose.yml`. |

## `whisper-speech-to-text` (Whisper large-v3-turbo)

| Env var | Default | Purpose |
|---|---|---|
| `WHISPER_MODEL` | `openai/whisper-large-v3-turbo` | Any `transformers`-compatible seq2seq ASR checkpoint. |
| `WHISPER_DEVICE` | `cuda:0` (or `cpu`) | Torch device. |
| `WHISPER_ATTN` | `sdpa` | Attention implementation, e.g. `flash_attention_2` if installed. |
| `WHISPER_CHUNK_LENGTH_S` | `30` | Chunking window (seconds) for long-form audio. |
| `WHISPER_BATCH_SIZE` | `8` | Batch size used by the `transformers` ASR pipeline. |

## `qwen-speech-to-text` (Qwen3-ASR)

| Env var | Default | Purpose |
|---|---|---|
| `QWEN_ASR_MODEL` | `Qwen/Qwen3-ASR-1.7B` | Model id passed to `Qwen3ASRModel.from_pretrained`. |
| `QWEN_ASR_DEVICE` | `cuda:0` (or `cpu`) | Torch `device_map`. |
| `QWEN_ASR_DTYPE` | `bfloat16` | One of `bfloat16`, `float16`, `float32`. |

## `ui` (Nuxt 3)

The UI never talks to the backend services directly from the browser; its Nitro server proxies
requests server-side. Configure the backend URLs it proxies to:

| Env var (Docker / `NUXT_*`) | Env var (local `nuxt dev`) | Default | Points at |
|---|---|---|---|
| `NUXT_TTS_URL` | `TTS_URL` | `http://localhost:8000` | `text-to-speech` |
| `NUXT_STT_URL` | `STT_URL` | `http://localhost:8001` | `whisper-speech-to-text` |
| `NUXT_QWEN_STT_URL` | `QWEN_STT_URL` | `http://localhost:8002` | `qwen-speech-to-text` |

In `docker-compose.yml` these are set to the service DNS names (`http://tts:8000`, `http://stt:8001`,
`http://qwen-stt:8002`). For local development outside Docker, set `TTS_URL`/`STT_URL`/`QWEN_STT_URL`
in your shell (or a `.env` file consumed by `nuxt dev`) if the backends aren't reachable on
`localhost` at their default ports.

## CPU-only builds

Every Python service's Dockerfile accepts a `TORCH_INDEX_URL` build arg to install CPU-only PyTorch
wheels instead of CUDA ones, for environments without an NVIDIA GPU:

```bash
docker build --build-arg TORCH_INDEX_URL=https://download.pytorch.org/whl/cpu -t <tag> ./text-to-speech
docker build --build-arg TORCH_INDEX_URL=https://download.pytorch.org/whl/cpu -t <tag> ./whisper-speech-to-text
docker build --build-arg TORCH_INDEX_URL=https://download.pytorch.org/whl/cpu -t <tag> ./qwen-speech-to-text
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
| `AGENT_LOGS_DB` | `../logs/agent-logs.db` | Log database shared with `whatsap`; Compose sets `/data/logs/agent-logs.db` |
| `AGENT_LOGS_ENABLED` | `true` | `false` turns logging of side panel exchanges off |
| `KNOWLEDGE_DIR` | `./knowledge` | Directory of the database (`index.md` + one file per note) |
| `MAX_FORM_HTML_CHARS` | `60000` | Page HTML beyond this is not sent to the model |
| `MAX_KNOWLEDGE_CHARS` | `40000` | Database text given to the model per form |
| `NUXT_ADD_DEBUG_LOGS` | — | `true` logs the model's replies (they can contain your data) |


| Env var | Default | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | — (required) | Anthropic API key for the chat agent |
| `ANTHROPIC_MODEL` | — (required) | Model id, e.g. `claude-sonnet-5` |
| `ANTHROPIC_BASE_URL` | unset (real Anthropic API) | Set to `http://localhost:5050` to point at the repo's local `llama-server` instead — same pattern as `whatsap/.env`. The Anthropic SDK reads this env var itself, so no code change is needed; pair it with placeholder `ANTHROPIC_API_KEY`/`ANTHROPIC_MODEL` values (e.g. `not-necessary`) |
| `MAX_TOKENS` | unset (SDK default) | Caps the agent's response length; also caps `llama-server`'s own generation when pointed at it (its `-n` flag) |
| `TAVILY_API_KEY` | — (required for `web_search`) | Backs the agent's `web_search` tool. Not validated at startup — a missing key only surfaces as an error when the tool is actually called |
| `EXTENSION_ID` | — (required) | The loaded extension's Chrome ID — restricts CORS to `chrome-extension://<id>` |
| `PORT` | `4100` | HTTP port the server listens on |
| `MAX_CONTEXT_CHARS` | `20000` | Max characters of attached page/selection text sent to the agent per message; longer text is truncated with a note |

### Running `ai-extension/server` in Docker

`docker-compose-whatsap.yml` has an `ai-extension-server` service alongside `whatsap` and
`llama-server`, sharing the root `.env.whatsap-llama` file (so `ANTHROPIC_BASE_URL` is
already `http://llama-server:5050` — the Docker service DNS name, not `localhost`, since
containers don't share a loopback interface). `EXTENSION_ID`/`PORT`/`MAX_CONTEXT_CHARS` are
set directly in the compose file's `environment:` block instead of a `.env`. Start it with:

```bash
docker compose -f docker-compose-whatsap.yml up -d llama-server ai-extension-server
```

Published on `http://localhost:4100` on the host either way, so the extension's `fetch`
calls need no changes between the Docker and bare-Node setups.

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

## LFM3 stacks (Liquid AI)

Three standalone Compose files run the WhatsApp bot on the
[LFM3 collection](https://huggingface.co/collections/LiquidAI/lfm3):

| File | LLM (`llama-server`) | Voice in | Voice out | Images / video |
|---|---|---|---|---|
| `whatsap-lfm3-docker-compose.yml` | LFM3-1.7B | Whisper `stt` | no | no |
| `whatsap-lfm3-stt-docker-compose.yml` | LFM3-1.7B | `lfm3-audio` (LFM3-Audio-2B Q4) | no | no |
| `whatsap-lfm3-stt-tts-docker-compose.yml` | LFM3-1.7B | `lfm3-audio` | yes | no |
| `whatsap-lfm3-stt-tts-vision-docker-compose.yml` | LFM3-1.7B for text, LFM3-VL-2B for images (two servers, see below) | `lfm3-audio` | yes | yes |
| `whatsap-lfm3-stt-tts-vision-kokoro-docker-compose.yml` | same as above | `lfm3-audio` (STT only) | yes, via `kokoro-tts` (Kokoro-82M v1.0) | yes |

- `lfm3-audio` (port 8010; LFM3-Audio-2B Q4_K_M GGUF run through your local llama.cpp build, see "llama.cpp binaries for `lfm3-audio`", ~1.1GB weights; each request spawns `llama-mtmd-cli`/`llama-tts`, so expect a model-load delay per call) serves `/stt` (same contract as Whisper) and `/tts` (JSON `{text, voice}` -> 24 kHz WAV) from the one GGUF.
- `kokoro-tts` (port 8020; `hexgrad/Kokoro-82M` v1.0, Apache-2.0, 82M params, 24 kHz mono; used only by `whatsap-lfm3-stt-tts-vision-kokoro-docker-compose.yml`): same `/tts` contract as `lfm3-audio` (`{text, voice: female|male, language}` -> `audio/wav`), so only whatsap's `TTS_URL` differs. `voice` may also be a Kokoro voice id (e.g. `af_heart`); unknown ids return 400. Env: `KOKORO_VOICE_FEMALE` (default `af_heart`) / `KOKORO_VOICE_MALE` (`am_michael`) for English `female|male`, `KOKORO_SPEED` (`1.0`), `KOKORO_DEVICE` (`cuda`/`cpu`, default auto), `KOKORO_TTS_MAX_CHARS` (`5000`; whatsap already chunks at `TTS_CHUNK_CHARS`). `language` maps `en en-gb es fr hi it ja pt zh` to Kokoro's language codes with a default female/male voice each; whatsap currently sends no `language`, so replies are read with the English voices — Portuguese or other-language text will be mispronounced until whatsap passes a language. GPU is optional: build with `--build-arg TORCH_INDEX_URL=https://download.pytorch.org/whl/cpu` and set `KOKORO_DEVICE=cpu` to free VRAM. Weights are cached in `./models`.
- `LFM3_HF_MODEL` (llama-server): `<repo>:<quant>`, downloaded to `./models/llama-cache` on first start.
- `VOICE_REPLY=true` + `TTS_URL` (whatsap): reply to voice notes with a voice note; `TTS_VOICE` = `female|male`.
  Long replies are split at sentence boundaries into pieces of `TTS_CHUNK_CHARS` (default `1200`, must stay under lfm3-audio's `LFM3_TTS_MAX_CHARS`, default 1500), synthesized one by one and joined into a single voice note. Replies over `TTS_MAX_TOTAL_CHARS` (default `6000`) are sent as text instead.
- `TTS_URL` alone (whatsap) enables the agent's on-demand `send_audio` tool: when asked ("read that summary to me", "make an audio of the story") it voices text from the conversation and sends it to the same chat as a voice note. Audio is never generated unless requested; `VOICE_REPLY` is only for automatically answering voice notes with voice. Without `TTS_URL` the tool tells the agent audio is unavailable.
- `VIDEO_FRAMES=<n>` (whatsap, max 16): video messages are sampled into n JPEG frames sent as images; unset/0 ignores videos.
- **Text and vision models** (`whatsap-lfm3-stt-tts-vision-docker-compose.yml`): llama-server serves one model per process, so there are two. `llama-server` (:5050, `LFM3-1.7B-GGUF:Q8_0`) handles all text, tool calls and the ai-extension; `llama-server-vision` (:5051 on the host, `LFM3-VL-2B-GGUF:Q8_0`, `CONTEXT_SIZE=16384`) is used only for turns whose latest user message carries images (photos, quoted images, video frames). `VISION_BASE_URL` (whatsap) points at it; unset, whatsap uses a single model for everything. `VISION_MODEL` optionally sets the vision model name (defaults to `ANTHROPIC_MODEL`). On the next text-only turn the agent returns to the text model and older images in the history are replaced with `[image omitted]`. Both servers share `./models/llama-cache`; budget extra GPU memory for the second model (the vision server's context is capped at 16384 for that reason).
- `devices/<device>/message-owners.json` (whatsap, automatic, last 500 entries): which named agent wrote each message the bot sent, used to route replies back to that agent. Safe to delete; replies to older messages then go to the default agent.
- File tools and `execute_bash` share one root, the device folder `devices/<device>/`: use `tasks/x.md`; the full `devices/<device>/tasks/x.md` form is accepted too.
- `AGENT_RECURSION_LIMIT=60` (whatsap): max LangGraph steps per request (default 100). One tool call costs ~6 steps (tools node, model, plus a before/after node per logging middleware), so 60 allows about 10 tool calls; on hitting it the agent replies with a fallback message instead of looping.
- `AGENT_TIMEZONE=America/Sao_Paulo` (whatsap, optional): IANA timezone the agent reports as "now" (system prompt stamp and `get_current_datetime`). Falls back to `TZ`, then the system zone, then UTC. The tool also accepts a timezone argument for other zones.
- `SCHEDULED_RECURSION_LIMIT` (whatsap, optional): step limit for scheduled task runs; defaults to twice `AGENT_RECURSION_LIMIT` since they are batch jobs with no user waiting.
- Scheduled tasks that hit the recursion limit are retried once after 10 minutes (the retry prompt says to check what is already saved and finish only the rest), then the chat is told and the task waits for its next scheduled time. The lfm3 compose files set `AGENT_TIMEZONE` (default `America/Sao_Paulo`).
- The agent's `fetch_url` tool converts HTML pages to readable text (headings, list items, link targets; scripts/styles dropped) before applying its 50,000-character cap, so small local models can read news-style pages.

## Post writer (`post-writer` agent)

| Variable | Default | Description |
|---|---|---|
| `GENERATE_POSTS_DIR` | `../generate-posts` (Docker: `/data/generate-posts`, mounted from `../generate-posts`) | Location of the `web/generate-posts` project. It needs its own `npm install` and `.env` (see its README). |
| `GENERATE_POSTS_TIMEOUT_MS` | `1500000` | Max time for one pipeline run |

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
