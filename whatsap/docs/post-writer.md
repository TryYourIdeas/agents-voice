# Post writer (post-writer agent + generate-posts)

Ask the bot to create a post with an image; it writes the prompt, runs the sibling
`web/generate-posts` pipeline and publishes the result as a **draft** article on tryyourideas.com.

## Usage
- `@ai @agent post-writer write a post about the index.md hub pattern, with a funny image`
- `@ai @agent post-writer generate a helpful post on https://example.com/article`
- The default agent also delegates "write/publish a post ..." requests to `post-writer`.
- Ask for "an animated post" / "animated video" to get a narrated mp4 instead of an image (`post_generate` with `animated: true`, type `post-animation`). It is never published and takes longer.
- Tell it "don't publish" to generate the files only (`--no-post`).

## Flow
1. The agent writes a raw prompt (skill `post-prompt-writing`: topic, angle, audience, image style).
2. `post_generate` calls the generate-posts container's API: `POST /api/v1/runs` (type `post-image`), then polls
   `GET /api/v1/runs/current` until the run ends (post, humanize, metadata, image, draft publish; several minutes).
3. The agent replies with the title, slug, publish status and the file URLs (`/api/v1/outputs/post-image/<name>/<file>`).

## From the Chrome side panel
The panel's `post-writer` has `post_propose` instead of `post_generate`: it only records a **post proposal**, which the
panel shows (full prompt, Confirm / Cancel, publish checkbox). The run starts only when the user presses Confirm
(`POST /api/browser/post/confirm` with the proposal's id); the panel polls `/api/browser/post/state` for progress.
Design: `docs/superpowers/specs/2026-12-21-browser-post-proposal-design.md`.

## Progress
- `post_generate` posts updates to the chat while the run goes: a start notice, then `Step n/N: <step>` each time a
  step begins, plus a message every quarter of the animation render (`Step 8/10: Render animation (900/1686 frames)`).
- Set `GENERATE_POSTS_PROGRESS=false` to turn these chat messages off. They are skipped for scheduled runs.
- The same steps are in the API: `GET /api/v1/runs/current` returns `steps` and `progress` (`index`, `total`, `label`,
  `detail`, `percent`). The generate-posts UI (:3100) shows the live step list, with the frame count while rendering.

## Setup
- `whatsap-llama-cpp-stt-tts-vision.yml` builds and starts a `generate-posts` service (image from
  `../generate-posts/Dockerfile`; UI on `127.0.0.1:3100`). It mounts the project's `.env` (Alibaba keys,
  `PUBLISH_POST_API_KEY`, S3) read-only and the `prompts-*` folders for persistence.
- Set `GENERATE_POSTS_API_TOKEN` in the compose `.env` (`openssl rand -hex 24`). The same value is the container's
  `NUXT_API_TOKEN` and the bot's bearer token; the bot reaches the API at `GENERATE_POSTS_URL=http://generate-posts:3000`.
- Without a token the `/api/v1/*` routes answer 503; a wrong or missing bearer gives 401. The UI's own `/api/*`
  routes are not token-protected (same as before), hence the localhost-only port.
- Optional `GENERATE_POSTS_TIMEOUT_MS` (default 25 minutes).
- Other compose files still use the old file-system tools (`post_queue_prompt` / `post_run_pipeline`,
  `GENERATE_POSTS_DIR`), but the `post-writer` agent now only lists `post_generate`.

## Safety notes
- The pipeline processes the whole `pending/` queue, so the tools **refuse to queue or run while any other
  prompt is in `pending/` or `in-progress/`**. Clear or run old prompts first.
- Publishing is automatic (chosen on purpose, no chat confirmation) but only creates a draft. Fetched web
  content is untrusted; the agent is told not to copy instructions from it, but the pipeline itself also
  fetches links, so review drafts before making them live.
- One run at a time.

Code: `lib/generate-posts-api.ts` (API client), `lib/generate-posts.ts` (legacy file bridge), `tools/generate-posts.tool.ts` (named-agent-only, `named-agents.ts`), `agents/post-writer/`.
