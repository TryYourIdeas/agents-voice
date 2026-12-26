#!/usr/bin/env bash

  BUILDX_BAKE_ENTITLEMENTS_FS=0 docker compose -f whatsap-llama-cpp-stt-tts-vision.yml up --build --remove-orphans 
