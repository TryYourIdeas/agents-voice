# test-qwen-api

Scripts that turn a rough topic into a finished post plus an AI-generated image or video, using Alibaba Cloud Model Studio (DashScope-compatible chat, image, and video generation) and optionally publishing the result to `tryyourideas.com`.

## Setup

```
npm install
```

Requires Node.js with native TypeScript support (Node 23.6+; developed against Node 26) since `s3-upload.ts` is run directly with `node`. The code uses ES modules (`"type": "module"`), so relative imports need the `.js` file extension.

Create a `.env` file in the project root with the following variables:

| Variable | Used by | Description |
|---|---|---|
| `ALIBABA_API_KEY` | image, video, chat | DashScope / Alibaba Cloud Model Studio API key |
| `ALIBABA_API_BASE_URL` | image, video | Base URL for the image/video synthesis + task-status endpoints |
| `ALIBABA_IMAGE_MODEL` | image | Image model name (optional, default `qwen-image-3.0`) |
| `ALIBABA_IMAGE_GENERATION_PATH` | image | Path for the synchronous image generation endpoint (optional, default `/api/v1/services/aigc/multimodal-generation/generation`) |
| `ALIBABA_VIDEO_SYNTHESIS_PATH` | video | Path for the video-synthesis endpoint |
| `ALIBABA_TASK_STATUS_PATH` | video | Path for polling async task status |
| `ALIBABA_IMAGE_GENERATION_PATH` | image | Path for the synchronous multimodal image-generation endpoint |
| `ALIBABA_IMAGE_MODEL` | image | Image model name (e.g. `qwen-image-3.0-pro`) |
| `ALIBABA_VIDEO_MODEL` | video | Video model name (e.g. `wan3.0-video`) |
| `ALIBABA_VIDEO_GENERATION_PATH` | video | Path for the asynchronous video-generation endpoint |
| `ALIBABA_VIDEO_GENERATION_TASK_STATUS_PATH` | video | Path for polling the video task status |
| `ALIBABA_AUDIO_MODEL` | post-with-animation | Speech model (e.g. `qwen-audio-3.0-tts-plus`) |
| `ALIBABA_AUDIO_GENERATION_PATH` | post-with-animation | Speech path (`/api/v1/services/audio/tts/SpeechSynthesizer`) |
| `ALIBABA_AUDIO_VOICE` | post-with-animation | A voice of that model (e.g. `longanlingxin`) |
| `VIDEO_WIDTH` / `VIDEO_HEIGHT` / `VIDEO_FPS` | post-with-animation | Frame size and rate (e.g. `1080`, `1920`, `30`) |
| `ALIBABA_COMPATIBLE_BASE_URL` | chat | OpenAI-compatible base URL for chat completions |
| `ALIBABA_CHAT_COMPLETIONS_PATH` | chat | Path for the chat completions endpoint |
| `ALIBABA_CHAT_MODEL` | chat | Chat model name (e.g. `qwen3.8-flash`) |
| `ANTHROPIC_COMPATIBLE_BASE_URL` | `test-anthropic.ts` | Base URL of the Anthropic-compatible API (the SDK appends `/v1/messages`). The test also uses `ALIBABA_API_KEY` and `ALIBABA_CHAT_MODEL` |
| `AWS_REGION` | s3 upload | AWS region for the S3 bucket |
| `AWS_S3_BUCKET` | s3 upload | Bucket used to host uploaded images |
| `AWS_S3_BUCKET_DIRECTORY` | s3 upload | Optional key prefix (folder path) uploaded images are placed under within the bucket |
| `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` | s3 upload | AWS credentials (omit to fall back to the default AWS credential chain) |
| `PUBLISH_POST_API_KEY` | post-with-image, tips-with-image | Bearer token for `POST https://tryyourideas.com/api/admin/news` and the `/admin/tips*` routes (same admin API key is valid on every `/api/admin/*` route) |
| `PUBLISH_POST_AUTHOR` | post-with-image | Author name attached to published articles |

## Scripts

### `post-with-image.js` — post + image pipeline

Processes queued prompt files into a finished post with an accompanying illustration, and (by default) publishes the result as a draft article.

```
node post-with-image.js [--no-post] [--image-only]
node post-with-image.js --social-post-only <path-to-post-directory>
```

- `--no-post` — skip publishing; still generates and saves the post, metadata, image(s), and social post.
- `--image-only` — skip the whole post pipeline (prompt improvement, post writing, humanizing, metadata, publishing, social post). The raw prompt file's text is used both to select and to feed the image-prompt skill(s) in place of a finished post, and only the resulting image(s) are generated and saved. Implies no publish, regardless of `--no-post`.
- `--social-post-only <path-to-post-directory>` — skip the whole pipeline and the prompt queue; read an already-written post and its slug from `<path-to-post-directory>/post.md` and `<path-to-post-directory>/metadata.json` (e.g. `./prompts-post/output/openai-agent-hacks-ausi-gov.md`), condense the post into a social post, and save it as `post-for-social-networks.md` in that same directory. The link appended to the social post is built from the `slug` field in `metadata.json`. Fails with a friendly error if the directory, `post.md`, or `metadata.json` is missing, or if `metadata.json` can't be parsed or has no `slug`.

**What it does, per queued prompt file (default, without `--image-only`):**
1. Improves the raw prompt (`prompt-improver` skill).
2. Writes the post (has access to a `fetch_url` tool for pulling in web content).
3. Humanizes the draft (`humanizer` skill).
4. Generates article metadata — `title`, `description`, and a unique SEO-friendly `slug` (`title-slug-<timestamp>`).
5. **Selects which image-prompt skill(s) to use** from every skill declaring `category: image-prompt` (currently `post-illustration-prompt` and `funny-post-image-prompt`), based on the *original raw prompt text* — the chat model picks one skill in almost all cases, or both if the raw prompt clearly and explicitly calls for two distinct visual treatments (e.g. a serious cover image and a separate funny one). For each selected skill, builds an image prompt from the finished post and generates a 1:1 illustration (compressed to ≤900KB, see `image.js`).
6. Unless `--no-post` is passed: if more than one image was generated, the chat model picks which one best fits the post's tone/content as the featured image; uploads that image to S3 and creates a **draft** article via `POST /admin/news` with `Authorization: Bearer $PUBLISH_POST_API_KEY`.

**Queue:** drop a `.txt`/`.md` file with a raw prompt into `prompts-post/pending/`. The script moves it through `prompts-post/in-progress/` and finally `prompts-post/done/` as it's processed; any file left in `in-progress/` from an interrupted run is retried first on the next invocation.

**Output:** for each processed file `prompts-post/pending/<name>`, results are written to `prompts-post/output/<name>/`:
- `post.md` — the finished post (skipped with `--image-only`)
- `metadata.json` — `{ title, slug, description }` (skipped with `--image-only`)
- `post-for-social-networks.md` — a condensed, ≤500-word teaser version of the post for social networks, ending with a `See full post in https://www.tryyourideas.com/news/<slug>` link (skipped with `--image-only`)
- `image-prompt.txt` — the illustration-style image prompt (when `post-illustration-prompt` is selected)
- `image-prompt-funny.txt` — the funny-style image prompt (when `funny-post-image-prompt` is selected)
- `image-<timestamp>-0.(png|jpg)` / `image-funny-<timestamp>-0.(png|jpg)` — the corresponding generated image(s)

### `post-with-video.js` — post + video pipeline

Same pipeline as `post-with-image.js`, but generates a short video instead of an image, and does not publish anywhere.

```
node post-with-video.js
node post-with-video.js --social-post-only <path-to-post-directory>
```

- `--social-post-only <path-to-post-directory>` — same as the flag on `post-with-image.js`: skip the whole pipeline and the prompt queue, read `post.md` and `metadata.json` from `<path-to-post-directory>`, condense the post into a social post, and save it as `post-for-social-networks.md` in that same directory.

**What it does, per queued prompt file:**
1. Improves the prompt, writes the post, humanizes it (same steps as above).
2. Generates article metadata (`title`, `description`, `slug`) — saved for reference, not published.
3. Builds a video prompt from the finished post (`post-video-prompt` skill) and generates a 10-second, 720P, 16:9 clip with the `ALIBABA_VIDEO_MODEL` model.
4. Builds a condensed, ≤500-word social post ending with a `See full post in https://www.tryyourideas.com/news/<slug>` link.

**Queue:** drop a prompt file into `prompts-video/pending/` (same pending → in-progress → done flow as above, in its own directory tree so it doesn't collide with the image pipeline's queue).

**Output:** `prompts-video/output/<name>/post.md`, `metadata.json`, `video-prompt.txt`, `post-for-social-networks.md`, and `video-<timestamp>.mp4`.

### `post-with-animation.js` — post + narrated animation pipeline

Turns each queued prompt into a post and an original, narrated SVG animation with captions, sound effects, music and a generated voice. It does not use a video-generation model. See the [user guide](docs/user-guides/manual.md) and [configuration](docs/user-guides/config.md). Needs `ffmpeg` and `npx playwright install chromium`.

```
node post-with-animation.js
node post-with-animation.js --render-only <path-to-post-directory>
node post-with-animation.js --social-post-only <path-to-post-directory>
```

**Queue:** `prompts-animation/pending/` → `in-progress/` → `done/`.

**Output:** `prompts-animation/output/<name>/` with `post.md`, `metadata.json`, `video-script.json`, `narration/*.wav`, `storyboard.json`, `post-for-social-networks.md` and `video-<timestamp>.mp4`.

`--render-only` rebuilds the video from the saved script, narration and storyboard with no API calls.

### `tips-with-image.js` — tip + image pipeline

Processes queued prompt files into a short, practical tip with an accompanying illustration, and
(by default) publishes the result as a draft tip via the `home` project's Tips API
(`POST /admin/tips`, on the same host and using the same admin bearer token as
`post-with-image.js`'s news publishing).

```
node tips-with-image.js [--no-post] [--image-only]
```

- `--no-post` — skip publishing; still generates and saves the tip text, metadata, and image.
- `--image-only` — skip the whole tip pipeline (prompt improvement, tip writing, humanizing,
  metadata, publishing). The raw prompt file's text is used both to select and to feed the
  image-prompt skill(s) in place of a finished tip, and only the resulting image(s) are generated
  and saved. Implies no publish, regardless of `--no-post`.

**What it does, per queued prompt file (default, without `--image-only`):**
1. Improves the raw prompt (`prompt-improver` skill).
2. Writes a short, concrete tip (has access to a `fetch_url` tool for pulling in web content).
3. Humanizes the draft (`humanizer` skill).
4. Generates the tip's `title`.
5. Selects and runs image-prompt skill(s) the same way `post-with-image.js` does, generating a
   1:1 illustration for the tip.
6. Unless `--no-post` is passed: if more than one image was generated, the chat model picks the
   featured one; uploads it via `POST /admin/tips/upload-image`, then creates the tip (`draft`
   status) via `POST /admin/tips` with `Authorization: Bearer $PUBLISH_POST_API_KEY`.

**Queue:** drop a `.txt`/`.md` file with a raw prompt into `prompts-tip/pending/`. The script moves
it through `prompts-tip/in-progress/` and finally `prompts-tip/done/` as it's processed; any file
left in `in-progress/` from an interrupted run is retried first on the next invocation.

**Output:** for each processed file `prompts-tip/pending/<name>`, results are written to
`prompts-tip/output/<name>/`:
- `tip.md` — the finished tip text (skipped with `--image-only`)
- `tip-metadata.json` — `{ title }` (skipped with `--image-only`)
- `image-prompt.txt` — the illustration-style image prompt (when `post-illustration-prompt` is
  selected)
- `image-prompt-funny.txt` — the funny-style image prompt (when `funny-post-image-prompt` is
  selected)
- `image-<timestamp>-0.(png|jpg)` / `image-funny-<timestamp>-0.(png|jpg)` — the corresponding
  generated image(s)

### `generate-image.js` — one-off image generation

Generates a single image directly from a prompt, skipping the whole post pipeline.

```
node generate-image.js "<prompt>"
```

- Defaults to `"generate the image of a boat"` if no prompt is given.
- Saves into `output/`. Uses the same `image.js` module as `post-with-image.js` (1664×928, compressed to ≤900KB).

### `generate-video.js` — one-off video generation

Generates a single video directly from a prompt, skipping the whole post pipeline.

```
node generate-video.js "<prompt>" [duration]
```

- `duration` — optional integer seconds, clamped to `2`–`10` (default `5`). Must be the last argument.
- Defaults to a sample sailing-boat prompt if none is given.
- Saves into `output/`. Uses `video.js` (720P, 16:9, model from `ALIBABA_VIDEO_MODEL`).

### `list-models.ts` — list available models

Prints the IDs of the models returned by `ALIBABA_COMPATIBLE_BASE_URL` + `/models` for your `ALIBABA_API_KEY`, one per line, sorted. Useful for choosing `ALIBABA_CHAT_MODEL` and `ALIBABA_IMAGE_MODEL`.

```
npx tsx list-models.ts
```

### `test-anthropic.ts` — check the Anthropic-compatible API

Uses the Anthropic SDK (`@anthropic-ai/sdk`) to run three tests against the Anthropic-compatible endpoint: a basic message, streaming, and a tool-use round trip. Prints `PASS`/`FAIL` for each and exits with code 1 if any test fails. It makes real API calls (four requests), so it uses a small amount of quota.

```
npx tsx test-anthropic.ts
```

### `s3-upload.ts` — manual S3 upload

Uploads a local file to the configured S3 bucket and prints its public URL.

```
npx tsx s3-upload.ts <path-to-image> [s3-key]
```

- `s3-key` — optional object key; defaults to the file's basename.

## Tests

```
npm test            # vitest: the animated video pipeline (needs ffmpeg and Chromium)
npm run typecheck
```

## Internal modules (not run directly)

- `video-engine/` — TypeScript engine of `post-with-animation.js`: script, speech, storyboard, SVG renderer and sound mixing; rules in `config/video/`
- `assets/characters/` — the reusable characters (SVG code, descriptions, reference sheet); see its [README](assets/characters/README.md)
- `post-common.js` — the post steps used by `post-with-animation.js`, copied from `post-with-video.js`
- `env.js` — tiny `.env` parser (`loadEnv`)
- `skills.js` — dynamically scans every subdirectory of `skills/`, parses each `SKILL.md`'s frontmatter, and exposes:
  - `findSkillByRole(role)` — looks up a single skill by its `role:` frontmatter field, not the directory name. Throws if no skill (or more than one) declares that role.
  - `findSkillsByCategory(category)` — looks up every skill declaring a given `category:` frontmatter field (used for the image-prompt skill selection below). Throws if any matching skill is missing a `role`, or if two skills in the same category share a `role`.
  - `readSkill(name)` — loads one skill by directory name directly.
  - `listSkills()` — lists every skill's `name`/`description`.
- `image.js` — DashScope image-synthesis client used by `generate-image.js` and `post-with-image.js`; also compresses output to ≤900KB
- `video.js` — DashScope video-synthesis client used by `generate-video.js` and `post-with-video.js`
- `s3.js` — S3 upload helper (`uploadFile`) used by `post-with-image.js` to get a public image URL before publishing

## Skills (`skills/`)

Markdown instruction sets injected as system prompts. Both pipelines discover skills dynamically by scanning `skills/` — **not** by directory name, so a skill's folder can be renamed freely as long as its frontmatter is unchanged.

Single-use steps (prompt improving, humanizing, video prompt) look up one skill by `role:` via `findSkillByRole`. Adding a new skill directory with `role: prompt-improver` (etc.) is picked up automatically on the next run; declaring a role that's already taken by another skill makes the pipeline fail fast with an "ambiguous role" error instead of silently guessing.

The image-prompt step is different: `post-with-image.js` calls `findSkillsByCategory('image-prompt')` to gather *every* skill declaring `category: image-prompt`, then has the chat model pick one or more of their `role:`s based on the original raw prompt text (see the pipeline description above). Adding a new `category: image-prompt` skill directory makes it available as a third option automatically, with no code changes — as long as it also declares a unique `role:`.

| Skill directory | `role:` | `category:` | Used by |
|---|---|---|---|
| `prompt-improver` | `prompt-improver` | — | both pipelines, to sharpen the raw prompt before writing |
| `humanizer` | `humanizer` | — | both pipelines, to rewrite the draft post |
| `post-illustration-prompt` | `image-prompt` | `image-prompt` | `post-with-image.js`, serious/illustration-style image prompt candidate |
| `funny-post-image-prompt` | `image-prompt-funny` | `image-prompt` | `post-with-image.js`, funny/meme-style image prompt candidate |
| `post-video-prompt` | `video-prompt` | — | `post-with-video.js`, to turn the post into a 10s 16:9 video prompt |
| `video-script` | `video-script` | — | `post-with-animation.js`, to write the narrated story beats |
| `video-storyboard` | `video-storyboard` | — | `post-with-animation.js`, to choose scenes, camera moves and cues |
| `didactic-video-prompt` | *(none)* | — | standalone; an educational-explainer video-prompt style (not wired into either pipeline) |

## Generation UI (`ui/`)

A local Nuxt 4 app for creating prompts and running the pipelines above without touching the terminal.

```
cd ui
npm install
npm run dev        # http://localhost:3000
```

1. Pick a type: **Post (image)** → `post-with-image.js`, **Post (video)** → `post-with-video.js`, **Tip (image)** → `tips-with-image.js`.
2. Enter a prompt name (slugified into the file name) and the raw prompt.
3. Optionally tick **Don't publish** (`--no-post`) or **Image only** (`--image-only`); the video type has no options.
4. **Generate** writes `<name>.md` into the type's `pending/` folder, starts the script, and streams its output. The progress panel ticks off the pipeline steps and, when done, links to the files in the output folder (with the image/video inline).

5. **Resume interrupted** appears when a run died part-way and left a prompt in `in-progress/`. It re-runs the type's script without adding a prompt (the scripts retry leftovers first), using the options ticked in the form.

Notes:
- One run at a time. The scripts process the **whole** `pending/` queue, so any other queued prompts are processed in the same run; the form warns when there are some.
- Config in `ui/.env` (see `ui/.env.example`): `NUXT_GENERATE_POSTS_ROOT` (defaults to the parent of `ui/`) and `NUXT_ADD_DEBUG_LOGS=true` for server tracing. The scripts keep using the root `.env`.
- Tests: `npm test` (vitest + testing-library) and `npm run test:e2e` (Playwright against fake pipeline scripts in `ui/e2e/fixture`).
