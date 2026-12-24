# Domain model — generate-posts

Status: **UNVALIDATED**. Invariants are those the code enforces today (cited) plus rules the README and specs state.
`ASSUMED` marks inferences. Names follow [glossary.md](glossary.md). File paths are relative to `generate-posts/`.

## Subdomains

See [README.md](README.md#step-0--subdomain-classification). Core: Content Production, Visual Selection, Animated
Video Production. Supporting: Publication, Prompt Queue. Generic: model/S3 providers.

## 1. Prompt Queue (supporting)

**Aggregate: `QueuedPrompt`** (identity: file name within a pipeline's queue; state = directory)
- States: `pending → in-progress → done`. Each pipeline has its **own** queue (`prompts-post`, `prompts-tip`,
  `prompts-video`, `prompts-animation`) so scripts never pick up each other's prompts.
- Invariants
  - A file left `in-progress` by an interrupted run is retried **before** pending ones.
  - Output goes to `output/<name>/`; a prompt is `done` only after its processing returned.
  - A failure leaves the file `in-progress` (`ASSUMED`: it is retried on the next run — see open questions).
- Commands: `claim`, `complete`. Events: `PromptClaimed`, `PromptProcessed` (not code events today).

## 2. Content Production (core)

**Aggregate: `ContentJob`** for one raw prompt; its product is a `Post` (or a `Tip`).

Fixed order of steps (the pipeline *is* the process): improve prompt → write → humanize → metadata → (social post) →
visuals → publish.

- Invariants
  - The post writer may only gather facts through `fetch_url`; the tool loop is bounded (15 iterations in
    `post-with-image.js`, 5 in `post-common.js`) and exceeding it **fails the job** rather than returning a partial post.
  - Page text given to the writer is capped at 24 000 characters and flagged `truncated`; the writer must work with
    it, not look for mirrors.
  - The improved prompt resolves ambiguity itself: the pipeline is non-interactive and **never asks questions**.
  - Metadata comes **only from the finished post** and invents no facts; a title is mandatory, description optional.
  - **Slug** is unique per run: `slug(title)` + `-<timestamp>`; the social post's link is built from it.
  - **Social post ≤ 500 words**, and always ends with the link to the post; no other call to action.
  - Chat requests retry **only network-level failures** (3 attempts, growing delay); HTTP errors are not retried.
  - A **Tip** has a title but no slug/description; it is not announced on social networks (`ASSUMED`).
- Commands: `improve`, `write`, `humanize`, `describe`, `condense` (social post). `--social-post-only <dir>`
  rebuilds the social post from a saved `post.md` + `metadata.json` (fails if either is missing or has no slug).
- Events: `PromptImproved`, `PostWritten`, `PostHumanized`, `MetadataBuilt`, `SocialPostBuilt`.
- Value objects: `Slug`, `Title`, `WordLimit(500)`, `PostUrl(<site>/news/<slug>)`.

## 3. Visual Selection (core)

**Policy: `ImageSkillSelection`** (input: raw prompt, candidate skills of category `image-prompt`)
- Chooses **one** skill in almost all cases; **both** only if the raw prompt clearly and explicitly asks for two
  distinct treatments (e.g. serious cover + funny one). Selection reads the *original raw prompt*, not the post.
- Each selected skill writes an image prompt **from the finished post**, and an illustration is generated (1:1,
  ≤ 900 KB, 1664×928 in `generate-image.js` — `ASSUMED` same size for pipelines).
- **Policy `FeaturedImage`:** with several illustrations the chat model picks the one that best fits the post's tone;
  with one, no choice is made.
- `--image-only`: raw prompt text stands in for the post; **no post, no metadata, no publication**.

## 4. Animated Video Production (core)

**Aggregate: `VideoScript` → `Storyboard`** (spec `docs/superpowers/specs/2026-11-29-animated-video-pipeline-design.md`).
- Invariants (validated in code)
  - Beat roles follow `config/video/narrative.json` order (provisional: hook, setup, question, explanation, turn,
    reveal, payoff); total narration is ~30–60 s of words.
  - Each beat's scene length = **measured duration of its narration WAV** (no word timestamps yet).
  - A storyboard may only use known scene types, actions and camera moves.
  - A camera move must be **allowed for the beat's role**, and the same non-static move never appears on consecutive beats.
  - Labels are short; cue positions are fractions in [0, 1].
  - The model writes **data, never markup**: the renderer runs only catalogue scenes (approach A in the spec).
- Commands: `writeScript`, `synthesizeNarration`, `storyboard`, `render`, `addSound`. `--render-only` replays saved artifacts
  with no API call.
- Events: `ScriptWritten`, `NarrationSynthesized`, `StoryboardValidated`, `VideoRendered`.
- Style rules are **provisional**; calibration against reference videos is blocked (backlog).

**`post-with-video.js` (Wan clip)** is the older alternative: one 10 s, 720P, 16:9 clip from a video prompt
(`post-video-prompt` skill); duration clamped 2–10 s; polls an asynchronous task. Does not publish.

## 5. Publication (supporting)

**Aggregate: `DraftArticle` / `DraftTip`** (lives on tryyourideas.com; this project only creates it)
- Invariants
  - **Always created with `status: draft`.** The pipeline never releases anything.
  - The image is uploaded first (S3 for articles; `POST /admin/tips/upload-image` for tips), then the article/tip is created.
  - Publication is **skipped** with `--no-post` or `--image-only`.
  - Authentication is a bearer admin key from `.env`; the author name is optional.
- Commands: `publishArticle`, `publishTip`. Events: `ArticleDrafted`, `TipDrafted`.

## 6. Generation Job (supporting) — `PLANNED (spec: 2026-12-24-generation-mcp-server-design.md)`

**Aggregate: `GenerationJob`** (identity: job id)
- States: `queued → running → done | failed`.
- Invariants: jobs run one at a time; a job that was running when the server stopped is `failed`; a publication from
  a job is a draft; an image for publication comes only from a job.
- Commands: `request`, `publishDraft`.

## Event catalogue (as named in this model; **not implemented as code events today**)

`PromptClaimed`, `PromptProcessed`, `PromptImproved`, `PostWritten`, `PostHumanized`, `MetadataBuilt`,
`SocialPostBuilt`, `ScriptWritten`, `NarrationSynthesized`, `StoryboardValidated`, `VideoRendered`,
`ArticleDrafted`, `TipDrafted`.

## Where the code does not yet express the model

- `post-with-image.js`, `tips-with-image.js` and `post-common.js` **duplicate** `fetchUrl`, `callModel`, retries and
  config (backlog: one shared module; `tests/post-common.test.ts` guards drift). The two tool-loop limits (15 vs 5)
  differ without a stated reason.
- `slug`, `limitWords`, queue transitions and storyboard validation are the natural pure, unit-testable domain
  functions; today only some sit in their own modules.
