#!/usr/bin/env bash
# Starts the model server on the host, waits until it has loaded the model, then starts the stack.
cd "$(dirname "$0")" || exit 1

MODEL_PORT="${MODEL_PORT:-1235}"
MODEL_START_SCRIPT="${MODEL_START_SCRIPT:-/mnt/data/llms/start-server.sh}"
MODEL_LOG="${MODEL_LOG:-$PWD/logs/llama-server.log}"
MODEL_WAIT_SECONDS="${MODEL_WAIT_SECONDS:-900}"

# llama-server answers 503 on /health while it loads, 200 once it can serve.
ready() { curl -sf -o /dev/null --max-time 5 "http://localhost:$MODEL_PORT/health"; }

if ready; then
  echo "Model server already running on port $MODEL_PORT."
else
  if [ ! -x "$MODEL_START_SCRIPT" ]; then
    echo "Model start script not found or not executable: $MODEL_START_SCRIPT" >&2
    exit 1
  fi
  mkdir -p "$(dirname "$MODEL_LOG")"
  # The script refers to paths relative to its own directory.
  (cd "$(dirname "$MODEL_START_SCRIPT")" && exec nohup "$MODEL_START_SCRIPT" >"$MODEL_LOG" 2>&1) &
  server_pid=$!
  echo "Waiting for the model server on port $MODEL_PORT (log: $MODEL_LOG)..."
  waited=0
  until ready; do
    if ! kill -0 "$server_pid" 2>/dev/null; then
      echo "The model server exited before it was ready. Last log lines:" >&2
      tail -n 20 "$MODEL_LOG" >&2
      exit 1
    fi
    if [ "$waited" -ge "$MODEL_WAIT_SECONDS" ]; then
      echo "The model server was not ready after ${MODEL_WAIT_SECONDS}s; see $MODEL_LOG. Run ./stop.sh to stop it." >&2
      exit 1
    fi
    sleep 5
    waited=$((waited + 5))
  done
  echo "Model server ready after about ${waited}s."
fi

docker compose -f whatsap-qwen4-35b-stt-tts-vision-compose.yml up --build
