# Generation Services and MCP Server Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (or
> superpowers:subagent-driven-development) to implement this plan task-by-task. Steps use checkbox syntax.

**Goal:** Each generation of `generate-posts` is one module, and agents can request one item through MCP.

**Architecture:** TypeScript modules in `generate-posts/generation/` hold the logic. The command-line scripts and a
new MCP server in `generate-posts/mcp/` use them. The bot connects as an MCP client.

**Tech Stack:** Node 26 (type stripping, no build), vitest, `@modelcontextprotocol/sdk` 1.x, `zod`,
`@langchain/mcp-adapters` (bot).

**Spec:** `docs/superpowers/specs/2026-12-24-generation-mcp-server-design.md`

## Global Constraints

- TypeScript with `erasableSyntaxOnly`; imports use the `.ts` extension.
- Command-line script names, arguments, output files and log lines do not change (the UI reads the log lines in
  `generate-posts/ui/shared/pipeline.ts`).
- Publication creates drafts only (`status: 'draft'`).
- Social post: 500 words maximum, then `See full post in <link>`. Video duration: 2 to 10 s.
- Port `GENERATION_MCP_PORT`, default `3120`, published on `127.0.0.1`. Token `GENERATION_MCP_TOKEN`, required.
- `post_generate`, `post_propose` and `/api/v1` do not change.
- No paid API call in tests. A real generation needs the approval of the user.

## Review Focus

1. A brief that links to `http://whatsap:3401/` or a redirect to it: `fetch_url` must refuse (Task 1).
2. A job id such as `../../.env` in `get_job`, `publish_draft` or `/files`: refused (Task 4).
3. A restart during a job: the job shows `failed`, not `running` (Task 4).
4. A provider error that contains the API key or a long response: the job error does not contain the key (Task 4).
5. The MCP server is down: the bot starts and `post_generate` still works (Task 6).

## Files

| File | Responsibility |
|---|---|
| `generation/llm.ts` | chat config, retries, tool loop |
| `generation/fetch-url.ts` | page fetch with the address rules |
| `generation/article.ts`, `tip.ts`, `social-post.ts` | writing |
| `generation/image.ts`, `video.ts` | style selection, prompt, media |
| `generation/animation.ts` | article to animation with `video-engine/` |
| `generation/publish.ts` | drafts |
| `mcp/jobs.ts` | `GenerationJob` states and files |
| `mcp/tools.ts`, `mcp/server.ts` | MCP tools, HTTP, token, files |
| `../whatsap/lib/generation-mcp.ts` | bot MCP client |

### Task 1: Chat and fetch

**Files:** Create `generation/llm.ts`, `generation/fetch-url.ts`, tests beside them. Modify `vitest.config.ts`,
`tsconfig.json` (include `generation/**`, `mcp/**`).

**Produces:**
- `type Chat = (system: string, user: string) => Promise<string>`
- `createChat(env: Record<string,string>, opts?: {tools?: boolean; maxIterations?: number; fetchImpl?: typeof fetch}): Chat`
- `fetchUrl(url: string, deps?: {lookup?, fetchImpl?}): Promise<{status: number; truncated: boolean; content: string}>`

- [ ] Tests: `refuses loopback, private, link-local and non-http addresses` (`127.0.0.1`, `10.0.0.1`,
  `172.18.0.2`, `192.168.1.1`, `169.254.169.254`, `[::1]`, `file:///etc/passwd`); `refuses a redirect to a private
  address`; `truncates at 24000 characters`; `retries network errors 3 times, not HTTP errors`;
  `fails after maxIterations tool calls`.
- [ ] Run `npx vitest run generation`. Expected: FAIL (modules do not exist).
- [ ] Implement. Resolve the host name and check every address; follow redirects manually.
- [ ] Run again. Expected: PASS. Commit `feat: chat and safe fetch_url modules for generate-posts`.

### Task 2: Writing modules

**Files:** Create `generation/article.ts`, `tip.ts`, `social-post.ts`, tests. Modify `post-with-image.js`,
`post-with-video.js`, `tips-with-image.js`, `post-with-animation.js`. Delete `post-common.js` and
`tests/post-common.test.ts`.

**Consumes:** `Chat`.
**Produces:**
- `writeArticle(chats: {plain: Chat; tools: Chat}, brief: string): Promise<{text, title, slug, description?}>`
  (improve → write → humanize → metadata)
- `writeTip(chats, brief): Promise<{text, title}>`
- `writeSocialPost(chat: Chat, article: string, link: string): Promise<string>`
- `slugify(title): string`, `buildUniqueSlug(title): string`

- [ ] Before the change, move the assertions of `tests/post-common.test.ts` that pin behaviour to the new tests.
  Add `calls the steps in order`, `throws when metadata has no title`, `limits the social post to 500 words`.
- [ ] Run. Expected: FAIL. Implement by moving the current prompts without changes. Run `npm test`. Expected: PASS.
- [ ] Point the four scripts at the modules. Keep each `console.log` step line.
- [ ] Check: `grep -c "function callModel\|function fetchUrl\|function humanize" *.js` gives 0 for each script.
  `node --check` on each script. `npm test` passes. Commit `refactor: one writing module for all pipelines`.

### Task 3: Media and publication modules

**Files:** Create `generation/image.ts`, `video.ts`, `animation.ts`, `publish.ts`, tests. Modify the scripts.

**Produces:**
- `generateImages(chat, {request, sourceText, outputDir, style?: 'serious'|'funny'}): Promise<{role, promptPath, files}[]>`
- `generateClip(chat, {sourceText, outputDir, duration?}): Promise<{promptPath, files}>`
- `generateAnimation(chat, {article, outputDir, seed, env}): Promise<{scriptPath, storyboardPath, videoPath}>`
- `publishArticleDraft(cfg, {title, slug, text, description?, imagePath})`, `publishTipDraft(cfg, {title, text, imagePath})`

`image.js`, `video.js`, `video-engine/` stay as the low level.

- [ ] Tests: `style serious skips the selection call`; `falls back to the serious style on a bad selection reply`;
  `clamps duration to 2..10`; `always sends status draft`; `escapes HTML in the body`.
- [ ] Run. Expected: FAIL. Implement. Run `npm test`. Expected: PASS.
- [ ] Point the scripts at the modules; same output file names. `npm test`, `node --check`.
  Commit `refactor: media and publication modules`.

### Task 4: Jobs

**Files:** Create `mcp/jobs.ts`, `mcp/jobs.test.ts`. Modify `.gitignore`, `.dockerignore` (add `jobs/`).

**Produces:** `createJobs(root: string, secrets: string[])` with
- `request(kind: string, run: (dir: string, progress: (line: string) => void) => Promise<Record<string, unknown>>): {id}`
- `get(id: string, waitSeconds?: number): Promise<Job>` where
  `Job = {id, kind, status: 'queued'|'running'|'done'|'failed', progress: string, result?, error?, files: string[]}`
- `file(id: string, name: string): string` (absolute path, or throws)

- [ ] Tests: `runs one job at a time in order`; `get waits until done or the time ends` (maximum 60 s);
  `marks running and queued jobs failed at start`; `refuses ids and names with / or ..`;
  `removes secret values from errors and cuts them at 500 characters`.
- [ ] Run. Expected: FAIL. Implement (state in `jobs/<id>/job.json`). Run. Expected: PASS.
  Commit `feat: generation jobs`.

### Task 5: MCP server and service

**Files:** Create `mcp/tools.ts`, `mcp/server.ts`, `mcp/server.test.ts`. Modify `package.json` (add the SDK and
`zod`, script `mcp`), `../whatsap-llama-cpp-stt-tts-vision.yml`, `../.env.example`, `../CLAUDE.md` (port table),
`../docs/user-guides/config.md`, `docs/index.md`, create `docs/user-guides/mcp.md`.

**Consumes:** Tasks 1 to 4.
**Produces:** `createServer(deps): http.Server` with `POST /mcp` (Streamable HTTP, stateless), `GET /files/<id>/<name>`,
`GET /health` (no token). Tools and inputs as in the spec table; `get_job(id, wait_seconds?)`.
`publish_draft(kind, title, body, image_job_id)` takes the first image of that job.

- [ ] Test with the SDK `Client` and false providers: `lists the eight tools`; `401 without the token on /mcp and
  /files`; `write_article returns a job id and get_job returns the article`; `publish_draft fails for a job with no
  image`; `rejects a foreign Host header`.
- [ ] Run. Expected: FAIL. Implement. Exit at start if the token is empty. Run `npm test`. Expected: PASS.
- [ ] Add the Compose service `generation-mcp`: image `generate-posts:latest`, `command: node mcp/server.ts`,
  `.env` mounted read-only, volume `./generate-posts/jobs:/app/jobs`, healthcheck on `/health`.
- [ ] Run `docker compose -f whatsap-llama-cpp-stt-tts-vision.yml up -d --build generation-mcp`, then
  `curl -i 127.0.0.1:3120/mcp -X POST`. Expected: healthy, `401`. Commit `feat: MCP server for generations`.

### Task 6: Bot client and documents

**Files:** Create `../whatsap/lib/generation-mcp.ts` and test. Modify `../whatsap/named-agents.ts`,
`../whatsap/agents/post-writer/agent.md`, `../whatsap/package.json`, `../whatsap/env.example`, the Compose file,
`../docs/domain/*` (remove `PLANNED`), `../docs/changes.md`.

**Produces:** `loadGenerationTools(env): Promise<StructuredTool[]>`, `[]` when `GENERATION_MCP_URL` is empty or the
server does not answer. The tools are named-only and listed in `post-writer` `allowed-tools`.

- [ ] Check the current API of `@langchain/mcp-adapters` in its documentation before you write code.
- [ ] Tests: `returns no tools when the URL is empty or the server is down`; `only post-writer gets the tools`;
  `the browser profile does not get them`.
- [ ] Run `pnpm test`. Expected: FAIL, then PASS after the implementation.
- [ ] Tell `post-writer`: full posts use `post_generate`; single items use the new tools, then `get_job`.
- [ ] Rebuild `whatsap` and `generation-mcp`. In the log, check that the tools loaded. Commit
  `feat: bot uses the generation MCP server`.

## Check at the end (needs approval, costs money)

One real `write_social_post` and one `generate_image` through MCP.
