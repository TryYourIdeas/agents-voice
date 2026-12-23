# LFM3-Audio-2B, Q4_K_M GGUF, run through llama.cpp (llama-mtmd-cli for ASR,
# llama-tts for TTS) instead of bf16 transformers: ~1.1GB weights vs ~3.5GB+.
#
# llama.cpp is NOT compiled here: the two binaries come from a build on the host,
# passed in as the `llamabin` build context (compose: LLAMA_BIN_DIR, see
# docs/user-guides/config.md). Requirements for that build:
#   - llama.cpp >= b11960 (LFM3), GGML_CUDA=ON with CUDA 13, BUILD_SHARED_LIBS=OFF
#   - targets llama-mtmd-cli and llama-tts
#   - built on Debian 13 or older glibc; the runtime below is trixie.
# Without compose:
#   docker build --build-context llamabin=<llama.cpp>/build/bin ./lfm3-audio
#
# The `cuda` stage only supplies the three CUDA runtime libraries the binaries
# link against; libcuda.so.1 is injected at run time by nvidia-container-toolkit
# (same layout as llama-server/Dockerfile.gpu).
FROM nvidia/cuda:13.0.2-runtime-ubuntu24.04 AS cuda

FROM debian:trixie-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 HF_HOME=/models HF_HUB_ENABLE_HF_TRANSFER=0
RUN apt-get update && apt-get install -y --no-install-recommends \
        python3 python3-venv ffmpeg libgomp1 libssl3 zlib1g libzstd1 ca-certificates curl \
    && rm -rf /var/lib/apt/lists/*
COPY --from=cuda /usr/local/cuda-13.0/targets/x86_64-linux/lib/libcudart.so.13 \
                 /usr/local/cuda-13.0/targets/x86_64-linux/lib/libcublas.so.13 \
                 /usr/local/cuda-13.0/targets/x86_64-linux/lib/libcublasLt.so.13 \
                 /usr/local/cuda/lib/
COPY --from=llamabin llama-mtmd-cli llama-tts /opt/llama/
# The runtime base is plain Debian, so ask the toolkit for the compute driver.
ENV LD_LIBRARY_PATH=/usr/local/cuda/lib PATH=/opt/llama:$PATH \
    NVIDIA_VISIBLE_DEVICES=all NVIDIA_DRIVER_CAPABILITIES=compute,utility
RUN python3 -m venv /venv
ENV PATH=/venv/bin:$PATH
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app.py .
ENV LFM3_PORT=3310
EXPOSE ${LFM3_PORT}
CMD ["sh", "-c", "exec uvicorn app:app --host 0.0.0.0 --port \"$LFM3_PORT\""]
