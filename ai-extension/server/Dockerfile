# Build context is the repo root (see the compose files' `context: .`).
#
# Node v26 is required: no build step, .ts files run directly via Node's
# native TypeScript support (same convention as whatsap/Dockerfile).
FROM node:26-slim

# curl for the container HEALTHCHECK.
RUN apt-get update && apt-get install -y --no-install-recommends \
        curl \
        ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# pnpm is pinned via packageManager in package.json; corepack installs the
# exact pinned version rather than whatever happens to be on the base image.
RUN npm install -g corepack@latest && corepack enable && corepack prepare pnpm@10.30.0 --activate

WORKDIR /app

COPY ai-extension/server/package.json ai-extension/server/pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

COPY ai-extension/server/ .

# Non-root: "node" is the base image's uid 1000, which must be able to write the
# text database and the job watches, bind mounts (./knowledge and ./data on the host).
RUN mkdir -p knowledge data && chown -R node:node /app
USER node

ENV NODE_ENV=production \
    PORT=3200
EXPOSE ${PORT}

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=5 \
    CMD curl -f http://localhost:${PORT}/health || exit 1

CMD ["node", "index.ts"]
