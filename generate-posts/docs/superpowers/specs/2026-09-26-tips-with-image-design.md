# `tips-with-image.js` — tip + image pipeline

## Context

`post-with-image.js` turns a queued raw prompt into a finished post plus an illustration, and
publishes it as a draft article via `POST /admin/news` on `tryyourideas.com`. We want the same
kind of pipeline for **tips**: short, practical, single-idea entries consumed by the Tips admin
feature that was recently added to the `home/` project (not `tips-and-tricks/`, which has an
older, unrelated Tips API with no image support).

The `home/` Tips API (`docs/api/admin-tips.openapi.yaml`,
`docs/api/admin-tips-upload-image.openapi.yaml`) exposes:

- `POST /admin/tips` — `{ title, bodyHtml, image? }` → creates a tip with `status: draft`.
- `POST /admin/tips/upload-image` — `multipart/form-data` (`file`, ≤5MB, jpeg/png/webp/gif) →
  `{ url }`.

Both routes live under the same host as `/admin/news` and accept the same admin bearer token
(`PUBLISH_POST_API_KEY` against `PUBLISH_BASE_URL`), since a personal admin API key is valid on
every `/api/admin/*` route.

## Goal

Add `tips-with-image.js`: given a queued raw prompt, write a short tip (title + HTML body),
generate an illustration for it, upload the image through the tips API's own upload endpoint, and
create the tip as a draft via `POST /admin/tips`.

## Non-goals

- No social-post generation (tips have no slug/URL to link back to, unlike news articles).
- No new image-prompt skill — the existing `image-prompt` category skills
  (`post-illustration-prompt`, `funny-post-image-prompt`) are reused unchanged.
- No shared module extraction between `post-with-image.js`, `post-with-video.js`, and
  `tips-with-image.js` — following the existing convention, each pipeline script is self-contained
  and duplicates the queue/chat/tool-loop scaffolding it needs.

## Design

### File layout

`tips-with-image.js` at the project root, structured like `post-with-image.js`:

- Same `.env`-driven `getChatConfig()` (`ALIBABA_*` vars, via `env.js`).
- Same `fetch_url` tool + `callModelWithTools` tool loop, for tip-writing steps that might need to
  pull in a URL from the raw prompt.
- Same `prompts-tip/{pending,in-progress,done}` queue handling (`listFiles`, move-through-states,
  retry of leftover `in-progress` files on startup) as the other two scripts.
- Same `image-prompt` skill selection / generation flow (`selectImagePromptSkills`,
  `buildIllustrationPrompt`, `generateImage`, `selectFeaturedImage` if more than one image is
  produced) reused verbatim from `post-with-image.js`.

### Content pipeline (per queued prompt file, default mode)

1. **Improve the prompt** — `prompt-improver` skill, same as posts (`findSkillByRole('prompt-improver')`),
   with the same "fully automated, no clarifying questions" framing already used in
   `improvePrompt`.
2. **Write the tip** — new `writeTip(config, improvedPrompt)`, analogous to `writePost` but with a
   system prompt that explicitly asks for **tip-length** output: a short, concrete, actionable tip
   (a few sentences to one short paragraph), not an article. Has `fetch_url` tool access via
   `callModelWithTools`, same as `writePost`. The model is asked to respond with a title line
   followed by the tip body, in a simple, parseable shape (e.g. a `# Title` first line, or a small
   fenced JSON object like `buildArticleMetadata` uses) — the implementation plan will pin down the
   exact format; either way, no new skill file is created for this, it's an inline prompt like
   `writePost`.
3. **Humanize** — `humanizer` skill, same as posts (`humanizePost` reused verbatim, renamed/aliased
   as needed).
4. **Extract title** — a small step (reusing the `buildArticleMetadata` JSON-extraction pattern)
   that produces just `{ title }` from the humanized tip, since tips need no slug or description.
5. **Convert to HTML** — reuse `textToHtml` from `post-with-image.js` to turn the humanized plain
   text into `<p>`-wrapped HTML for `bodyHtml`.
6. **Generate the image** — same flow as posts: select image-prompt skill(s) based on the raw
   prompt, build an illustration prompt from the tip body, generate the image(s)
   (`generateImage`), and if more than one was produced, pick the featured one via
   `selectFeaturedImage`.
7. **Upload the image** — new `uploadTipImage(publishConfig, filePath)`: builds a
   `multipart/form-data` body with Node's built-in `FormData`/`Blob` (reading the file into a
   `Blob`, no new dependency), POSTs to `${PUBLISH_BASE_URL}/admin/tips/upload-image` with
   `Authorization: Bearer ${PUBLISH_POST_API_KEY}`, and returns the `url` from the JSON response.
8. **Create the tip** — new `publishTip(publishConfig, tip)`: `POST /admin/tips` with
   `{ title, bodyHtml, image }`, same bearer auth, same `PUBLISH_BASE_URL`. No `status` is sent
   (defaults to `draft` server-side, matching how `post-with-image.js` creates draft articles).

Config: no new env vars. `getPublishConfig()` is reused as-is (`PUBLISH_POST_API_KEY`,
`PUBLISH_BASE_URL`); `PUBLISH_POST_AUTHOR` is simply unused since tips have no author field.

### CLI

```
node tips-with-image.js [--no-post] [--image-only]
```

- `--no-post` — skip the `POST /admin/tips` call (and therefore the image upload, since there's
  no tip to attach it to); still writes the tip text and generates/saves the image(s) locally.
- `--image-only` — skip prompt improvement/tip-writing/humanizing entirely; use the raw prompt
  file's text directly to select and feed the image-prompt skill(s), save the resulting image(s),
  and stop (implies no publish, same semantics as `post-with-image.js`).
- No `--social-post-only` equivalent — out of scope (see Non-goals).

### Queue and output

- Queue directory: `prompts-tip/{pending,in-progress,done}/`, same lifecycle as the other two
  pipelines (leftover `in-progress` files retried first, then `pending` files processed and moved
  through `in-progress` → `done`).
- Output directory: `output/<prompt-filename>/`, containing:
  - `tip.md` — the finished tip text (skipped with `--image-only`)
  - `tip-metadata.json` — `{ title }` (skipped with `--image-only`)
  - `image-prompt.txt` / `image-prompt-funny.txt` — same as posts, per selected skill
  - `image-<timestamp>-0.(png|jpg)` / `image-funny-<timestamp>-0.(png|jpg)` — same as posts

### Error handling

Follows the existing scripts' style throughout: let errors from HTTP calls, JSON parsing, and file
I/O propagate up to `main()`'s single `.catch` (log `Error: <message>`, exit 1). No new retry or
fallback logic beyond what `post-with-image.js` already does (e.g. leftover `in-progress` files
are retried on next invocation, same as today).

### Documentation

Update `README.md`:
- Add a `### tips-with-image.js — tip + image pipeline` section (CLI usage, pipeline steps, queue,
  output), mirroring the existing `post-with-image.js` section.
- Add `prompts-tip/pending/` etc. to the queue description.
- No new `.env` variables to document (reuses `PUBLISH_POST_API_KEY` / author row already listed,
  minus the author usage note for tips).

## Testing

No test suite exists in this project (`test.sh` is a manual smoke script for image generation).
Verification will be manual: run `node tips-with-image.js --image-only` against a sample prompt
file to confirm image generation/upload works, then a full run with `--no-post` to confirm tip
text generation, then (if the user wants to actually exercise `/admin/tips`) a full run without
flags against a real or local `home/` instance.
