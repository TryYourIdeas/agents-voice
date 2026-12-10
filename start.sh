cd /mnt/data/llms
./start-server.sh &
cd /mnt/data/sources/tryyourideas/web/whatsap-agent
docker compose -f whatsap-qwen4-35b-stt-tts-vision-compose.yml up --build 
