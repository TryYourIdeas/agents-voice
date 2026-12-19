lms server start --bind 0.0.0.0 --port 1235
lms load qwen/qwen3.6-35b-a3b -c 65536 --parallel 1
docker compose -f whatsap-qwen3.6-stt-tts-vision-compose.yml up --build
