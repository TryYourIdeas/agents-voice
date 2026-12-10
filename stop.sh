#!/usr/bin/env bash
# Stops the whatsap stack, then any leftover llama-server containers
# (e.g. started from another compose file / project).
cd "$(dirname "$0")" || exit 1


docker compose -f whatsap-qwen4-35b-stt-tts-vision-compose.yml down --remove-orphans

# llama-server images: llama-server-lfm3-gpu, llama-server-lfm3-vl-gpu, ...
leftover=$(docker ps -q --filter "ancestor=llama-server-lfm3-gpu:latest" --filter "ancestor=llama-server-lfm3-vl-gpu:latest"; docker ps -q --filter "name=llama-server")
if [ -n "$leftover" ]; then
  echo "Stopping leftover llama containers:"
  echo "$leftover" | sort -u | xargs docker stop
fi

# The model server started by start.sh. Matched by its port, so llama-server
# containers (port 5050) are left alone.
MODEL_PORT="${MODEL_PORT:-1235}"
server="^([^ ]*/)?llama-server .*--port $MODEL_PORT( |\$)"
if pgrep -f "$server" >/dev/null; then
  echo "Stopping the model server on port $MODEL_PORT..."
  pkill -f "$server"
  for _ in $(seq 30); do
    pgrep -f "$server" >/dev/null || break
    sleep 1
  done
  if pgrep -f "$server" >/dev/null; then
    echo "It did not exit in 30s; killing it."
    pkill -9 -f "$server"
  fi
fi
