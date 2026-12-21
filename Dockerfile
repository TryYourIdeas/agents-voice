# generate-posts: the Nuxt UI + token-protected /api/v1 API (ui/) plus the pipeline scripts it spawns
# (post-with-image.js, tips-with-image.js, ...) from the project root. Build context is the project root.
FROM node:26-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY ui/package.json ui/package-lock.json ./ui/
RUN npm --prefix ui ci
COPY . .
RUN npm --prefix ui run build

FROM node:26-slim
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
# Pipeline scripts, skills, prompt templates and assets (the .dockerignore keeps secrets and queues out).
COPY . .
COPY --from=build /app/ui/.output ./ui/.output
# The runner spawns `node <script>` here; prompt queues/outputs live in volumes (see compose).
ENV NUXT_GENERATE_POSTS_ROOT=/app \
    PORT=3000 \
    HOST=0.0.0.0
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=5 \
  CMD node -e "fetch('http://localhost:3000/api/runs/current').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "ui/.output/server/index.mjs"]
