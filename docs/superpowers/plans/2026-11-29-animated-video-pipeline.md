# Narrated Animation Video Pipeline Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `node post-with-animation.js` turns a queued prompt into a post and an original narrated SVG/CSS animation with captions, music, sound effects and a voice from `ALIBABA_AUDIO_MODEL`.

**Architecture:** The chat model writes two JSON documents, a narration script and a storyboard, which code validates against `config/video/*.json`. Narration is synthesised per beat and its measured length drives a timeline. Headless Chromium draws that timeline through a `seek(timeMs)` page, `ffmpeg` encodes the frames, then mixes music and effects, then the voice.

**Tech Stack:** Node 26 (native TypeScript type stripping), ES modules, SVG/CSS, Playwright (Chromium), ffmpeg/ffprobe 7.1, vitest.

**Spec:** `docs/superpowers/specs/2026-11-29-animated-video-pipeline-design.md`

## Global Constraints

- Branch `feat/animated-video-pipeline`. Never commit to `main`. Do not create a PR; push and give the compare URL. Commit trailer: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Never `git add -A`. Do not commit `.env`, `master-prompt.md`, `docs/story-characters/`, user prompt files or anything under `output/`.
- No change to `post-with-video.js`, `video.js`, `generate-video.js`, `skills/post-video-prompt/` or `ui/`.
- `.env` belongs to the user: ask before editing it, and never print secret values.
- New TypeScript uses erasable syntax only (no `enum`, no parameter properties), `import type` for types, and relative imports with the real extension (`.ts`; existing JavaScript modules keep `.js`).
- Required `.env` values, no code defaults: `ALIBABA_API_KEY`, `ALIBABA_API_BASE_URL`, `ALIBABA_AUDIO_MODEL`, `ALIBABA_AUDIO_GENERATION_PATH`, `ALIBABA_AUDIO_VOICE`, `VIDEO_WIDTH`, `VIDEO_HEIGHT`, `VIDEO_FPS` (proposed 1080, 1920, 30). Optional: `NUXT_ADD_DEBUG_LOGS=true` for trace logs.
- Frames are a pure function of time: no `Date`, `performance.now`, `Math.random`, timers or `requestAnimationFrame` in `video-engine/stage/`.
- Model-supplied text reaches the page only through `textContent`. The page makes no network requests.
- Model steps (script, storyboard) get at most 2 retries. No fallback to Wan or a placeholder video.
- No claim that output matches GeoGlobeTales. The style is provisional.
- Tests never call a paid API. Real API calls happen only in the steps that say so.

## Review Focus

1. **Model reply is prose, fenced or broken JSON:** fenced JSON is accepted; anything else is retried with the error, then fails naming the step. (Task 2)
2. **A long unbroken word, URL or maximum-length label:** it wraps or is split and stays inside its box. (Task 4)
3. **Text containing markup or quotes** (`<img src=x onerror=…>`): shown literally; nothing is parsed or requested. (Task 5)
4. **Speech API returns 200 without a usable audio URL, or the download is not audio:** a clear error naming the beat; no video is produced. (Task 1)
5. **A run stops partway through rendering or mixing:** no half-written `video-*.mp4` is left, and rerunning the in-progress prompt works. (Tasks 5, 6)

## File Structure

| Path | Responsibility |
|---|---|
| `video-engine/types.ts` | Shared data types |
| `video-engine/settings.ts`, `log.ts` | `.env` values, debug logging |
| `video-engine/config.ts` | Loads `config/video/*.json` |
| `video-engine/llm.ts` | JSON reply parsing, validate-and-retry, skill templating |
| `video-engine/script.ts`, `storyboard.ts` | Generate and validate the two documents |
| `video-engine/voice.ts` | Speech synthesis and audio duration |
| `video-engine/timeline.ts` | Beat durations to start times and frame count |
| `video-engine/stage/` | Browser code: `main.ts`, `camera.ts`, `captions.ts`, `text.ts`, `motion.ts`, `svg.ts`, `characters.ts`, `scenes/*.ts` |
| `video-engine/render.ts` | Chromium frames to silent MP4 |
| `video-engine/sound.ts`, `mix.ts` | Synthesised music/effects; ffmpeg mixing |
| `video-engine/produce.ts` | The video steps in order, plus render-only |
| `video-engine/assets/fonts/` | Noto Sans Regular and Bold with their licence |
| `config/video/{narrative,camera,style,catalogue}.json` | Rules shared by prompts, validator and renderer |
| `skills/video-script/`, `skills/video-storyboard/` | Model instructions |
| `post-common.js`, `post-with-animation.js` | Copied post steps; the new CLI |

Tests sit next to their module as `*.test.ts`.

---

### Task 1: Project setup and a working voice

**This task is a gate: if no real synthesis succeeds, stop and report to the user.**

**Files:**
- Create: `video-engine/{types,settings,log,voice}.ts`, `video-engine/voice.test.ts`, `video-engine/settings.test.ts`, `video-engine/try-voice.ts`, `vitest.config.ts`
- Modify: `package.json`, `tsconfig.json`

**Interfaces — Produces:**

```ts
// types.ts
interface ScriptBeat { id: string; role: string; narration: string; visualIntent: string }
interface VideoScript { title: string; beats: ScriptBeat[] }
interface NarratedBeat extends ScriptBeat { audioFile: string; audioMs: number }
// settings.ts
interface VideoSettings { apiKey: string; apiBaseUrl: string; audioModel: string; audioPath: string;
  audioVoice: string; width: number; height: number; fps: number; debug: boolean }
function readVideoSettings(env: Record<string, string>): VideoSettings
// log.ts
function debugLog(enabled: boolean, tag: string, message: string): void
// voice.ts
function synthesizeSpeech(s: VideoSettings, text: string, fetchImpl?: typeof fetch): Promise<Buffer>
function probeDurationMs(file: string): Promise<number>
function synthesizeNarration(s: VideoSettings, script: VideoScript, outDir: string, fetchImpl?: typeof fetch): Promise<NarratedBeat[]>
```

- [ ] **Step 1: Set up tooling.** `npm install -D playwright vitest`. Set `scripts.test` to `vitest run` and add `scripts.typecheck` as `tsc --noEmit`. `vitest.config.ts` includes only `video-engine/**/*.test.ts` and `tests/**/*.test.ts`. In `tsconfig.json` add `video-engine/**/*.ts` to `include`, and set `noEmit`, `allowImportingTsExtensions`, `erasableSyntaxOnly`, `verbatimModuleSyntax` and `lib: ["ES2022","DOM","DOM.Iterable"]`.
- [ ] **Step 2: Write failing tests.**
  - `readVideoSettings` throws `<NAME> not found in .env` for each required name; throws for non-integer, zero or odd `VIDEO_WIDTH`/`VIDEO_HEIGHT` and for `VIDEO_FPS` outside 1–60.
  - `synthesizeSpeech` (stubbed fetch) POSTs to `apiBaseUrl + audioPath` with bearer auth and body `{model, input: {text, voice, format: 'wav', sample_rate: 24000}}`, then downloads `output.audio.url` **without** the `Authorization` header.
  - Review Focus 4: rejects with the status and body on non-2xx; rejects when `output.audio.url` is missing; rejects when the download is non-2xx or does not start with `RIFF`.
  - A network error is retried, 3 attempts in total; an HTTP error is not retried.
  - `synthesizeNarration` writes `<outDir>/narration/<beat.id>.wav`, removes stale files in that folder first, and an error message contains the beat id.
- [ ] **Step 3: Run `npm test`.** Expected: FAIL, modules not found.
- [ ] **Step 4: Implement.** Use a 120 s `AbortSignal.timeout` per request. `probeDurationMs` runs `ffprobe` through `execFile` and rejects when there is no positive duration.
- [ ] **Step 5: Run `npm test && npm run typecheck`.** Expected: PASS. `node list-models.ts` still works.
- [ ] **Step 6: Find a voice.** Read the Qwen-Audio-TTS voice list linked from https://help.aliyun.com/en/model-studio/qwen-audio-tts-http-api. `try-voice.ts <voice> "<sentence>"` takes the voice from the command line (other settings from `.env`), saves a WAV to a path you pass or to `output/`, and prints its duration.
- [ ] **Step 7: Real synthesis (paid, a few short sentences).** Ask the user for permission to add the five new `.env` lines, or ask them to add them. Run `try-voice.ts`, starting with `longanhuan_v3.6` and an English voice from the list. Expected: a WAV with a positive duration. Report the working voices and their file paths so the user can listen and choose. If the token-plan host rejects every request, stop.
- [ ] **Step 8: Commit** `feat: add speech synthesis for animated videos`.

---

### Task 2: Narrative rules and the narration script

**Files:**
- Create: `config/video/narrative.json`, `video-engine/{config,llm,script}.ts`, `video-engine/llm.test.ts`, `video-engine/script.test.ts`, `skills/video-script/SKILL.md`

**Interfaces:**
- Consumes: `VideoScript`.
- Produces:

```ts
type ChatFn = (system: string, user: string) => Promise<string>
function parseJsonReply(reply: string): unknown
function generateValidated<T>(opts: { step: string; chat: ChatFn; system: string; user: string;
  validate: (value: unknown) => { value?: T; errors: string[] } }): Promise<T>   // 1 try + 2 retries
function renderTemplate(template: string, vars: Record<string, string>): string  // {{NAME}}
function loadVideoConfig(): VideoConfig   // { narrative } now; camera, catalogue, style added by later tasks
function validateScript(value: unknown, rules: NarrativeRules): { value?: VideoScript; errors: string[] }
function generateScript(chat: ChatFn, post: string, config: VideoConfig): Promise<VideoScript>
```

`narrative.json`: `roles` in order `hook, setup, question, explanation, turn, reveal, payoff`, each with `id`, `description`, `maxRepeat` (`explanation`: 3, others: 1), all required; `totalWords: {min: 75, max: 150}`; `maxBeatWords: 40`; `status: "provisional"`.

- [ ] **Step 1: Write failing tests.**
  - `parseJsonReply` accepts bare JSON and a fenced block; throws on prose and on truncated JSON.
  - `generateValidated`: a bad reply then a good one returns the value, and the second user message contains the first error; three bad replies reject with a message containing the step name, after exactly 3 calls.
  - `renderTemplate` throws on an unresolved placeholder and on an unused variable.
  - `validateScript` accepts a valid fixture and reports: missing role, wrong order, `explanation` four times, total words 74 and 151, a 41-word beat, empty narration, duplicate id, an id not matching `^[a-z0-9-]+$` (ids become filenames).
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement,** and write the skill (`role: video-script`) with `{{NARRATIVE_RULES}}`. It must require: one clear AI idea taught step by step, an original hook and payoff, only facts present in the post, the post's language, plain spoken sentences, and a JSON-only reply matching `VideoScript`. `generateScript` loads it with `findSkillByRole('video-script')`.
- [ ] **Step 4: Run `npm test && npm run typecheck`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add video script skill and narrative validation`.

---

### Task 3: Catalogue, camera rules and the storyboard

**Files:**
- Create: `config/video/catalogue.json`, `config/video/camera.json`, `video-engine/storyboard.ts`, `video-engine/storyboard.test.ts`, `skills/video-storyboard/SKILL.md`
- Modify: `video-engine/{types,config}.ts`

**Interfaces:**
- Consumes: `NarratedBeat`, `generateValidated`, `renderTemplate`.
- Produces:

```ts
interface Cue { at: number; target: string; effect: string; sound?: string }
interface CharacterSpec { id: string; kind: string; action: string; position: 'left' | 'center' | 'right' }
interface StoryboardBeat { beatId: string; scene: { type: string; content: Record<string, unknown> };
  characters: CharacterSpec[]; camera: { move: string; target?: string }; transition: string; cues: Cue[] }
interface Storyboard { beats: StoryboardBeat[] }
function validateStoryboard(value: unknown, beats: NarratedBeat[], config: VideoConfig): { value?: Storyboard; errors: string[] }
function generateStoryboard(chat: ChatFn, beats: NarratedBeat[], config: VideoConfig): Promise<Storyboard>
```

`catalogue.json` describes each scene's content with field types `text {max}`, `int {min,max}`, `enum {values}`, `object {fields}`, `list {min,max,item}`, each optionally `required`. One generic validator reads it. A `text` field named `id` declares a cue target.

| Scene type | Content (character limits) |
|---|---|
| `title-card` | `title` 40, `subtitle` 60 optional |
| `flow-diagram` | `nodes` 2–5 of `{id, label 18}`; `links` 1–6 of `{from, to, label 14 optional}` |
| `chat-window` | `messages` 1–4 of `{id, from user\|ai, text 80}` |
| `neural-network` | `layers` int 2–4, `inputLabel` 18, `outputLabel` 18 |
| `shield-attack` | `asset` 18; `attacks` 1–3 of `{id, label 18}`; `outcome` blocked\|breached |
| `document-pipeline` | `documents` 1–4 of `{id, label 18}`; `processor` 18; `result` 18 |
| `comparison` | `left`, `right`: `{title 18, items 1–3 of {id, label 24}}` |
| `character-scene` | `bubble` 60, `bubbleType` say\|think |

Also: `characterKinds` `person`, `ai`; `actions` `idle, talk, point, think, react`; `transitions` `cut, fade, slide`; `effects` `appear, highlight, pulse`; `sounds` `appear, whoosh, alert, success`; `maxCharacters` 2; `maxCues` 6. `character-scene` requires at least one character.

`camera.json`: `moves` `hold, push-in, pull-out, pan, follow, reveal`, each `{scaleFrom, scaleTo, easing, usesTarget, static}` (only `hold` is static; `follow` uses a target). `roleMoves`: hook `push-in, reveal`; setup `hold, pan`; question `push-in, hold`; explanation `follow, pan, hold`; turn `pull-out, push-in`; reveal `reveal, pull-out`; payoff `hold, pull-out`. Status `provisional`.

- [ ] **Step 1: Write failing tests:** a valid fixture passes; each of these is reported: missing, extra or reordered `beatId`; unknown scene type, character kind, action, transition, effect, sound or move; unknown content field; missing required field; text one over its limit; list outside its range; duplicate element id (including a character id); link or cue or camera target naming no element; `follow` without a target; move not allowed for the role; the same non-static move on consecutive beats (while `hold, hold` passes); `at` of -0.1 or 1.1; 3 characters; 7 cues. Every role in `narrative.json` has a non-empty `roleMoves`, and every move is used by some role.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement,** and write the skill (`role: video-storyboard`) with `{{CATALOGUE}}` and `{{CAMERA_RULES}}`, filled with the JSON files themselves. It must require visuals that show what the narration says, cues placed where the words occur, varied scenes with no filler, a consistent character id and kind across beats, and a JSON-only reply. The user message lists each beat's id, role, narration, visual intent and `audioMs`.
- [ ] **Step 4: Run `npm test && npm run typecheck`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add storyboard skill, catalogue and camera rules`.

---

### Task 4: Timeline, camera, captions and text layout

**Files:**
- Create: `video-engine/timeline.ts`, `video-engine/stage/{camera,captions,text,motion}.ts`, `config/video/style.json`, tests for each module
- Modify: `video-engine/{types,config}.ts`

`NarrativeRules`, `CameraMove`, `CameraConfig`, `Catalogue`, `Style` and `VideoConfig` (`{narrative, camera, catalogue, style}`) live in `types.ts` and mirror their JSON files; Tasks 2–4 each add their own.

**Interfaces — Produces:**

```ts
interface TimedBeat { storyboard: StoryboardBeat; narration: string; startMs: number; durationMs: number; voiceStartMs: number; audioMs: number }
interface Timeline { width: number; height: number; fps: number; totalMs: number; frameCount: number; beats: TimedBeat[] }
function buildTimeline(beats: NarratedBeat[], board: Storyboard, s: Pick<VideoSettings,'width'|'height'|'fps'>, style: Style): Timeline
function ease(name: 'linear' | 'inOutCubic' | 'outCubic' | 'outBack', p: number): number   // motion.ts
function seededRandom(seed: number): () => number                                         // motion.ts
function cameraAt(move: CameraMove, progress: number, frame: {width: number; height: number},
  target?: {x: number; y: number}): { scale: number; cx: number; cy: number }
function splitCaption(narration: string, maxChars: number): string[]
function captionAt(phrases: string[], msIntoVoice: number, audioMs: number): string
function wrapText(text: string, maxWidth: number, measure: (s: string) => number): string[]
```

`style.json` starts with `leadInMs` 150, `tailMs` 250, `transitionMs` 300, `captionMaxChars` 42, plus palette, line weight, font family and size, and motion durations. Each beat lasts `leadInMs + audioMs + tailMs`; `frameCount = ceil(totalMs * fps / 1000)`.

- [ ] **Step 1: Write failing tests.**
  - Timeline: beats are contiguous; two beats of 1000 ms and 2000 ms give `totalMs` 3800, second `startMs` 1400, `voiceStartMs` 1550, `frameCount` 114 at 30 fps.
  - Easing returns 0 at 0 and 1 at 1, and clamps outside. `seededRandom` repeats for one seed.
  - Camera: progress 0 and 1 give `scaleFrom` and `scaleTo`; for every configured move, at 11 progress points and with corner targets, the view rectangle stays inside the frame.
  - Captions: phrases rejoin to the narration and respect `maxChars` (except a single longer word, which is split); time per phrase is proportional to length; before 0 shows the first phrase, after `audioMs` the last. A text without spaces is still split.
  - Review Focus 2: with `measure = s => s.length * 10` and width 100, a 45-character word and a long URL give lines all at most 10 characters, with no characters lost.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement** as pure functions with no DOM access.
- [ ] **Step 4: Run `npm test && npm run typecheck`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add animation timeline, camera and caption logic`.

---

### Task 5: Renderer with the first drawings

Only `title-card`, `flow-diagram` and `character-scene`, both character kinds and all five actions, so the look can be judged early.

**Files:**
- Create: `video-engine/render.ts`, `video-engine/stage/{main,svg,characters}.ts`, `video-engine/stage/scenes/{index,title-card,flow-diagram,character-scene}.ts`, `video-engine/assets/fonts/`, `video-engine/render.test.ts`, `video-engine/fixtures/sample.ts`

**Interfaces:**
- Consumes: Task 4.
- Produces:

```ts
// stage/scenes/index.ts
interface SceneContext { layer: SVGGElement; width: number; height: number; style: Style }
interface SceneView { targets: Map<string, { element: SVGElement; x: number; y: number }>; update(progress: number): void }
type SceneDrawing = (ctx: SceneContext, content: Record<string, unknown>) => SceneView
const SCENES: Record<string, SceneDrawing>
// stage/main.ts, exposed as window.stage
load(input: { timeline: Timeline; style: Style; camera: CameraConfig }): Promise<void>   // waits for fonts
seek(timeMs: number): void
// render.ts
function openStage(timeline: Timeline, config: VideoConfig): Promise<{ frame(timeMs: number): Promise<Buffer>; close(): Promise<void> }>
function renderVideo(timeline: Timeline, config: VideoConfig, outFile: string, onProgress?: (done: number, total: number) => void): Promise<void>
```

- [ ] **Step 1: Write failing browser tests** (small 270×480, 10 fps fixtures):
  - `frame(t)` returns identical bytes when called, after seeking elsewhere, again and from a second stage.
  - Frames at the start and middle of an animated beat differ.
  - Review Focus 3: a label of `<img src=x onerror="fetch('http://x')">` appears as literal text content, no `img` element exists and no request is attempted.
  - Every text element's bounding box lies inside the frame for maximum-length labels, at 270×480 and 480×270.
  - `renderVideo` output: `ffprobe` reports h264, `yuv420p`, the requested size and fps, and `frameCount` frames.
  - Review Focus 5: a timeline whose scene type is unknown rejects, and neither `outFile` nor a temporary file remains.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement.** `page.route('**/*')` serves a fixed fake origin from memory and disk (an HTML shell, fonts, and `stage/*.ts` passed through `stripTypeScriptTypes` from `node:module`, served as JavaScript) and aborts everything else. No bundler. Layout is relative to `width` and `height`, with a bottom band reserved for captions, which sit outside the camera transform. `seek` pauses every `document.getAnimations()` entry and sets `currentTime` relative to its beat. Cues apply `appear`, `highlight` and `pulse` to targets; elements with an `appear` cue are hidden before it. Any page error or failed request rejects. PNG screenshots go to `ffmpeg -f image2pipe` with backpressure, writing to a temporary name that is renamed only on exit code 0. Copy Noto Sans Regular and Bold from `/usr/share/fonts/truetype/noto/`, with the OFL licence text. If Chromium is missing, run `npx playwright install chromium`.
- [ ] **Step 4: Run `npm test && npm run typecheck`.** Expected: PASS.
- [ ] **Step 5: Look at the frames.** Save a contact sheet of the sample fixture to the scratchpad, view it, and fix overlaps, clipping and unreadable text.
- [ ] **Step 6: Commit** `feat: render SVG animations to video`.

---

### Task 6: Music, sound effects and voice mix

**Files:**
- Create: `video-engine/{sound,mix}.ts`, their tests, `assets/music/README.md`

**Interfaces:**
- Consumes: `Timeline`, `NarratedBeat`.
- Produces:

```ts
const SFX: Record<string, () => Float32Array>              // 48000 Hz mono
function synthBed(durationMs: number, seed: number): Float32Array
function encodeWav(samples: Float32Array, sampleRate: number): Buffer
function chooseMusic(dir: string, seed: string): string | null   // .mp3 .wav .m4a .ogg .flac, sorted, picked by hash
function addMusicAndSound(timeline: Timeline, musicDir: string, seed: string, workDir: string): Promise<string>   // bed.wav
function addVoice(silentVideo: string, bedWav: string, timeline: Timeline, beats: NarratedBeat[], outFile: string): Promise<void>
```

- [ ] **Step 1: Write failing tests,** using generated tones as voice and music:
  - The WAV header and sample count are correct; samples stay within [-1, 1]; each catalogue sound is in `SFX`; `synthBed` is repeatable.
  - `chooseMusic` returns null for a missing or empty folder, ignores `README.md`, and is repeatable.
  - Music shorter and longer than the timeline both give a bed of `totalMs` ±100 ms; effects appear at `startMs + at * durationMs`.
  - Final file: video stream copied, one AAC stream, durations within 100 ms of `totalMs`, `volumedetect` `max_volume` at or below -0.5 dB.
  - With a continuous test voice during part of the timeline, the music's level (measured on a frequency the voice does not use) is lower during the voice than outside it.
  - Review Focus 5: an unreadable music file rejects, naming the file, and no final `outFile` remains.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement.** First pass: music (looped or trimmed, faded in and out) or the synthesised bed, plus effects, into `bed.wav`. Second pass: voice clips placed with `adelay` at `voiceStartMs`, `sidechaincompress` ducking the bed, `amix normalize=0`, `alimiter`, `-c:v copy`, temporary name then rename.
- [ ] **Step 4: Run `npm test && npm run typecheck`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: mix music, sound effects and voice`.

---

### Task 7: Look checkpoint (stop for the user)

**Files:**
- Create: `video-engine/render-sample.ts`

- [ ] **Step 1:** `render-sample.ts <output-dir>` produces a sample of about 10 seconds: three hand-written beats (the three drawings, both characters, at least three camera moves), real synthesised narration (paid), rendering and both mixes. It prints frame count and elapsed time.
- [ ] **Step 2:** Run it. Check the MP4 with `ffprobe`, view a contact sheet, and fix visible defects.
- [ ] **Step 3: Commit** `feat: add animated sample renderer`.
- [ ] **Step 4: Stop.** Give the user the MP4's full path, the render time with the estimate for 60 seconds, the defects still visible, and note that you could not listen to the audio. **Do not start Task 8 until the user approves the look.**

---

### Task 8: Remaining scene drawings

**Files:**
- Create: `video-engine/stage/scenes/{chat-window,neural-network,shield-attack,document-pipeline,comparison}.ts`, `video-engine/coverage.test.ts`
- Modify: `video-engine/stage/scenes/index.ts`, `video-engine/render.test.ts`

**Interfaces:** Consumes the Task 5 `SceneDrawing`. Each list item with an `id` is registered in `targets`.

- [ ] **Step 1: Write failing tests.** Coverage: the keys of `SCENES` equal the catalogue scene types; every character kind, action, transition and effect has an implementation; every catalogue sound is in `SFX`; every key in `style.json` is read somewhere in `video-engine/`. For each new scene with maximum content, at both aspect ratios: text stays inside the frame, every id is a target, and start and end frames differ.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement** the five drawings, applying the user's feedback from Task 7. Each must show its process in motion (tokens through network layers, attacks hitting the shield, documents moving through the processor), not only fade in.
- [ ] **Step 4: Run `npm test && npm run typecheck`,** then view a contact sheet of every scene. Expected: PASS and no clipping or overlap.
- [ ] **Step 5: Commit** `feat: add remaining animation scenes`.

---

### Task 9: The new script

**Files:**
- Create: `video-engine/produce.ts`, `video-engine/produce.test.ts`, `post-common.js`, `post-with-animation.js`, `tests/post-with-animation.test.ts`, `tests/post-common.test.ts`

**Interfaces:**
- Consumes: everything above.
- Produces:

```ts
function produceVideo(opts: { chat: ChatFn; post: string; outputDir: string; settings: VideoSettings; seed: string; fetchImpl?: typeof fetch }):
  Promise<{ scriptPath: string; storyboardPath: string; videoPath: string }>
function renderOnly(outputDir: string, settings: VideoSettings): Promise<string>
```

```js
// post-common.js: copied unchanged from post-with-video.js
export { getChatConfig, callModel, improvePrompt, writePost, humanizePost, buildArticleMetadata,
  buildUniqueSlug, buildSocialPost, writeSocialPostFile, loadPostAndSlug };
```

- [ ] **Step 1: Write failing tests.**
  - `produceVideo` with a scripted `chat` and stubbed speech fetch writes `video-script.json`, `narration/*.wav`, `storyboard.json` and one `video-<ms>.mp4`, and logs in order: `Writing video script...`, `Generating narration...`, `Building storyboard...`, `Rendering animation...`, `Adding music and sound...`, `Adding voice...`. Intermediate silent video and bed files are removed. It warns, without failing, when the narration totals under 25 s or over 75 s.
  - A storyboard that fails 3 times rejects and leaves no MP4.
  - `renderOnly` makes no chat or fetch calls, revalidates both documents, and names the missing file when one is absent.
  - CLI, run in a temporary copy with a local stub server for chat and speech: a pending prompt ends in `prompts-animation/done/`; a failed one stays in `in-progress/` with exit code 1 and succeeds when rerun; `prompts-video/` is untouched; `--render-only` and `--social-post-only` without a path fail with a usage message.
  - `post-common.js`: each exported function's source equals the same function in `post-with-video.js` (read as text).
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement.** Follow the queue, option parsing and file outputs of `post-with-video.js`, using `prompts-animation/`. Copy the helpers and constants the exported functions need, including the `fetch_url` tool. Music comes from `assets/music/`; the music seed is the post slug. `debugLog` records each step's inputs by size or id, durations and ffmpeg arguments, never the API key.
- [ ] **Step 4: Run `npm test && npm run typecheck`.** Expected: PASS.
- [ ] **Step 5: Run** `git diff --stat origin/main -- post-with-video.js video.js generate-video.js skills/post-video-prompt ui`. Expected: no output.
- [ ] **Step 6: Commit** `feat: add post-with-animation pipeline`.

---

### Task 10: End-to-end run and documentation

**Files:**
- Create: `docs/user-guides/{config,manual,features}.md`, `docs/index.md`, `docs/backlog.md`, `/mnt/data/sources/tryyourideas/web/docs/architecture/next/adrs/ADRanimated-video-renderer.md` (outside this repository)
- Modify: `README.md`, `docs/changes.md`

- [ ] **Step 1: Real run (paid).** Copy `prompts-video/pending/ai-video.md` to `prompts-animation/pending/`, leaving the original, and run `node post-with-animation.js`. Expected: exit 0 and the prompt in `done/`.
- [ ] **Step 2: Inspect the result.** `ffprobe` the MP4; check length (about 30–60 s), size, fps, audio and peak level. View contact sheets covering every beat. Compare each beat's visuals with its narration and the camera move with `camera.json`. Fix recoverable defects with a failing test first, then use `--render-only` to avoid repeat API calls.
- [ ] **Step 3: Write the documentation.** `config.md`: every new `.env` value, `assets/music/` and the licence responsibility, requirements. `manual.md`: both options and the queue, step by step, with a mermaid diagram and frames from the real output. `features.md`: what exists, and that the style is provisional. `backlog.md`, each with description, value and consequence of omission: reference calibration, the comparison loop, a shared post-steps module, web UI support, word-level sync. The ADR records renderer approach A and the two rejected ones.
- [ ] **Step 4: Run `npm test && npm run typecheck && git status --short`.** Expected: PASS, and no untracked user files staged.
- [ ] **Step 5: Commit** `docs: document the animated video pipeline`, push with `git push -u origin feat/animated-video-pipeline`, and give the user the compare URL https://github.com/TryYourIdeas/generate-posts/compare/main...feat/animated-video-pipeline. Report the MP4 path, what was verified, visible defects, that look and sound need the user's judgement, and likely `README.md`/`docs/changes.md` conflicts with `bugfix/image-missing-dispatcher-import` if it is still unmerged.
