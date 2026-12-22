# agents-voice

A self-hosted AI system that has two Docker Compose stacks:

| Stack | Compose file | Contents |
|---|---|---|
| Speech | `docker-compose.yml` | Text to speech with cloned voices, a local language model and a web UI |
| WhatsApp | `whatsap-llama-cpp-stt-tts-vision.yml` | A WhatsApp agent, speech to text, spoken replies, the web UI and the server of the Chrome extension |

Run only one stack at a time, because they use the same ports.

## Documentation

Start at [`docs/index.md`](./docs/index.md). The primary documents are:

- [User manual](./docs/user-guides/manual.md): how to use the web UI, the bot and the extension
- [Configuration](./docs/user-guides/config.md): environment variables, ports and volumes
- [Features](./docs/user-guides/features.md): what each part can do
- [API](./docs/user-guides/api.md): endpoints
- [Troubleshooting](./docs/user-guides/troubleshooting.md): Docker and GPU failures

## Prerequisites

- Docker and Docker Compose
- An NVIDIA GPU with a recent driver and
  [`nvidia-container-toolkit`](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html)
- Sufficient disk space for the model files. The services download most models into `./models` at the first start.

## Speech stack

| Service | Port | Function |
|---|---|---|
| `tts` | 8000 | FastAPI service for Qwen3-TTS (`text-to-speech/`) |
| `ui` | 3000 | Nuxt 3 web UI (`ui/`) |
| `llama-server` | 5050 | Local OpenAI/Ollama-compatible model server, on the CPU |

The `llama-server` image needs two items that are not in git: a `llama/` folder with a built `llama-server`, and the
model file `model-qwen3.5/Qwen3.5-4B-UD-Q4_K_XL.gguf`.

1. Build llama.cpp:

   ```bash
   git clone https://github.com/ggml-org/llama.cpp ../llama.cpp
   cmake -S ../llama.cpp -B ../llama.cpp/build -DCMAKE_BUILD_TYPE=Release
   cmake --build ../llama.cpp/build --config Release -j"$(nproc)"
   mkdir -p llama && cp ../llama.cpp/build/bin/* llama/
   ```

2. Download the model from [unsloth/Qwen3.5-4B-GGUF](https://huggingface.co/unsloth/Qwen3.5-4B-GGUF):

   ```bash
   huggingface-cli download unsloth/Qwen3.5-4B-GGUF Qwen3.5-4B-UD-Q4_K_XL.gguf --local-dir model-qwen3.5
   ```

3. Start the stack:

   ```bash
   docker compose up --build
   ```

4. Open `http://localhost:3000`.

Voice clone is off in this stack. Refer to [`config.md`](./docs/user-guides/config.md#voice-clone).

## WhatsApp stack

The bot (`whatsap/`) is a LangChain agent for WhatsApp Web. It has more than one device, scheduled tasks, named
agents and memory. The `ai-extension` Chrome side panel uses the same agent.

The stack uses a model server that runs on the host on port 1235. It does not use `llama/` or `model-qwen3.5/`.

For the items that you need before the first start, refer to the
[manual](./docs/user-guides/manual.md#12-start-the-whatsapp-stack). Then:

1. Start the model server.
2. Run `./start.sh`.
3. Open `http://localhost:3000/connect` and connect a device.

Run `./stop.sh` to stop the stack. This script also stops the model server on port 1235.

For the internal design, refer to `whatsap/CLAUDE.md` and the [domain model](./docs/domain/README.md).

## Chrome extension

Refer to the [manual](./docs/user-guides/manual.md#5-chrome-extension) and `ai-extension/CLAUDE.md`.

## CPU-only build of `tts`

```bash
docker build --build-arg TORCH_INDEX_URL=https://download.pytorch.org/whl/cpu -t <tag> ./text-to-speech
```

## Tests

| Project | Command |
|---|---|
| `ui/` | `npm test`, `npm run test:e2e` |
| `whatsap/` | `pnpm test` |
| `ai-extension/server/` | `pnpm test` |
| `ai-extension/extension/` | `npm test`, `npm run test:e2e` |
