# Build context is the repo root (see docker-compose-whatsap.yml's
# `context: .`) so this Dockerfile can also copy in lib/langchain-agent-kit,
# a sibling package this project's package.json depends on via `file:`.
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

# langchain-agent-kit is copied to /lib — this package's
# "file:../../lib/langchain-agent-kit" dependency resolves against it the
# same way it does on disk (ai-extension/server -> ai-extension -> repo
# root -> lib): path resolution above the filesystem root clamps to root,
# so both this and whatsap's single-".." path land on the same /lib.
#
# pnpm's "file:" protocol packs the target directory into node_modules
# rather than symlinking back to it, so whatever's on disk here (including
# raw .ts source) ends up physically inside node_modules. Node's native TS
# type-stripping refuses to strip types for anything under node_modules
# (ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING, no override flag exists),
# so the shared lib must be pre-compiled to plain JS before the "file:"
# dependency is packed — hence `npm run build` here before `pnpm install`.
COPY lib/langchain-agent-kit /lib/langchain-agent-kit
# --include=dev ensures the "typescript" devDependency this build needs is
# installed even though NODE_ENV=production is set later in this Dockerfile
# (matches whatsap/Dockerfile's equivalent step, where it's set earlier).
RUN npm --prefix /lib/langchain-agent-kit install --include=dev && npm --prefix /lib/langchain-agent-kit run build
COPY ai-extension/server/package.json ai-extension/server/pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

COPY ai-extension/server/ .

# Non-root container user — this server has file/bash tool access (see
# CLAUDE.md's Security note), so it shouldn't also run as root. "node" is the
# base image's uid 1000: the text database is a bind mount (./knowledge on the
# host), which must be writable by the user that owns it there.
RUN mkdir -p knowledge && chown -R node:node /app
USER node

ENV NODE_ENV=production
EXPOSE 4100

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=5 \
    CMD curl -f http://localhost:4100/health || exit 1

CMD ["node", "index.ts"]
