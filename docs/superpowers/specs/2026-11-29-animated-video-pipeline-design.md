# Narrated animation video pipeline: design

Status: approved on 2026-11-29

## Intent

`post-with-video.js` turns a queued prompt into a post and a video: one Wan clip of at most 10 seconds. Add a new script, `post-with-animation.js`, that turns a queued prompt into a post and an original, narrated, didactic animation about AI topics, drawn with SVG/CSS so that characters, camera and timing are controlled exactly, with music, sound effects and a voice produced by `ALIBABA_AUDIO_MODEL`.

The long-term goal comes from `master-prompt.md`: narrative structure, animation behaviour and camera language as consistent as practical with the GeoGlobeTales format, without copying its content or assets.

## Scope

`master-prompt.md` is split into three pieces of work. **This design covers the first only.**

1. **Engine and pipeline (this design):** skills, voice, animation renderer, sound, integration. Its style is provisional.
2. **Reference calibration (later design):** full-frame analysis of 3–4 reference videos that the user supplies with permission to use. It produces narrative, voice, visual and camera rules that replace the provisional ones. Blocked until the files exist.
3. **Comparison and quality loop (later design):** side-by-side comparison against the calibrated rules.

Piece 2 should only need to change skill text and the configuration files described below, plus new drawings where the references require them.

### Where this departs from `master-prompt.md`

| Master prompt | This design | Reason |
|---|---|---|
| ElevenLabs voice | `ALIBABA_AUDIO_MODEL` | User instruction |
| Repair the existing skill | New skills | User asked for new ones |
| Output in `FINAL/` | `prompts-animation/output/<prompt>/` | Same layout as the other pipelines (builder's call) |
| Calibrate before building the engine | Build first, calibrate later | No authorised reference files yet |

## Non-goals and anti-goals

- No claim that the output matches GeoGlobeTales. Nothing has been measured yet.
- No change to `post-with-video.js`; it keeps working with Wan.
- No AI image or video generation. No stock footage.
- No downloading of reference videos.
- Not 3D.
- A failure even if it runs: a slideshow of static cards with a voice over it, random camera movement, or the same zoom on every scene.

## Approaches

The user chose code-drawn SVG/CSS animation over keeping Wan, because AI topics suit simple drawings that can be animated precisely. Within that choice:

| Approach | Trade-off |
|---|---|
| **A. The model writes a storyboard (data) that uses a library of hand-built scenes, characters and camera moves** (chosen, builder's call) | Consistent and testable, and camera rules are enforced in code. Visual variety is limited to what the library contains. |
| B. The model writes free SVG/CSS for each scene | Unlimited variety, but quality is unpredictable, characters drift, camera rules cannot be enforced, and the renderer would run model-written markup. |
| C. Use Remotion as the renderer | Mature tooling, but adds React (the user prefers Vue) and has licence conditions for companies that would need checking. |

## Pipeline

`post-with-animation.js` is a new script. It has its own queue, `prompts-animation/` (`pending`, `in-progress`, `done`, `output`), so the two scripts never pick up each other's prompts (builder's call).

It runs the same post steps as `post-with-video.js` (improve, write, humanize, metadata, social post), with the same behaviour. Those functions are not exported today, so they are copied into a module used by the new script, which leaves `post-with-video.js` untouched (builder's call). Sharing one module between both scripts goes in the backlog. In place of the video prompt and Wan steps, it runs:

1. **Script.** The `video-script` skill turns the post into JSON: an ordered list of beats, each with an `id`, a narrative `role`, the `narration` text and a visual intent. Roles and their required order come from `config/video/narrative.json` (provisional: hook, setup, question, explanation, turn, reveal, payoff). Code validates the order and the total word count, which gives a video of about 30–60 seconds.
2. **Voice.** Each beat is synthesised separately to WAV. Each file's measured duration sets the length of its scene, so scenes and narration stay aligned without word timestamps.
3. **Storyboard.** The `video-storyboard` skill receives the beats, their durations and the catalogue. It returns, per beat: a scene type and its content (short labels, items, connections), characters and actions, one camera move, a transition, and cues placed as a fraction (0–1) of the beat.
4. **Validation.** Code rejects unknown scene types, actions or camera moves, camera moves not allowed for the beat's role, the same non-static camera move on consecutive beats, over-long labels and cues outside 0–1.
5. **Render.** A silent MP4.
6. **Sound.** Music and sound effects are added.
7. **Voice mix.** Narration is laid on top, with the music lowered while the voice plays. This produces `video-<timestamp>.mp4`.

The user's order (animation, then music and sound, then voice) is the **mixing** order. The voice files have to be **generated** before rendering, because their durations set the animation timing.

Steps 1 and 3 get at most two retries, with the validation errors sent back to the model. After that the run fails and the prompt stays in `in-progress/`, as today. The new pipeline never falls back to Wan or to a placeholder video.

## Renderer

- One HTML page containing the SVG stage, loaded in headless Chromium through Playwright.
- The page exposes `seek(timeMs)`. Everything on screen is a function of that time. CSS animations are paused and positioned with the Web Animations API. No wall clock and no unseeded randomness, so the same storyboard produces the same frames.
- One screenshot per frame is piped to `ffmpeg` (H.264, `yuv420p`).
- A virtual camera transforms the whole stage. Moves (hold, push-in, pull-out, pan, follow, reveal) and their easing are defined in `config/video/camera.json`, along with which moves each narrative role allows.
- Colours, line weights, fonts and motion timings are in `config/video/style.json`. Fonts are local files, with no network requests during rendering.
- Model-supplied text is inserted as text, never as markup. The page makes no network requests.
- Captions show the narration a phrase at a time, timed in proportion to text length within each beat. The narration uses the same language as the post.

## First catalogue

- **Scene types:** title card, flow diagram (nodes, links, moving data), chat window, neural network, shield/attack, document pipeline, side-by-side comparison, character with thought or speech.
- **Characters:** a small original cast of simple flat vector figures (at least one person and one AI), with idle, talk, point, think and react actions. `docs/story-characters/` may inspire them; those files are the user's and are not committed or required.

## Voice

- `POST {ALIBABA_API_BASE_URL}{ALIBABA_AUDIO_GENERATION_PATH}` with the model, text, voice, `format: wav` and sample rate. The response gives a temporary audio URL to download.
- Checked on 2026-11-29: the token-plan host recognises the path `/api/v1/services/audio/tts/SpeechSynthesizer` with the configured model (an empty request was rejected for its text). **Not yet checked:** a successful synthesis, and which voice names work. This is the first implementation task. If it fails, stop and report.
- The documentation offers word timestamps only in streaming mode. Word-level sync is not in this version.

## Music and sound

- If `assets/music/` contains audio files, one is chosen deterministically per video, then looped or trimmed with fades. The user is responsible for the licence of files placed there.
- If it is empty, code synthesises a simple ambient bed.
- Sound effects (appear, whoosh, alert, success) are synthesised in code and triggered by storyboard cues.

## Code and configuration

- New code is TypeScript in `video-engine/`, run directly by Node 26 and imported by `post-with-animation.js`. Separate modules for script, voice, storyboard and validation, renderer, and audio mix.
- Skills: `skills/video-script/` (role `video-script`) and `skills/video-storyboard/` (role `video-storyboard`), loaded with the existing `findSkillByRole`. The catalogue and narrative rules are inserted into their prompts from the same files the validator and renderer read, so they cannot drift apart. A test fails if a configuration entry is unused or a catalogue entry has no implementation.
- New required `.env` values, with no hidden defaults: `ALIBABA_AUDIO_GENERATION_PATH`, `ALIBABA_AUDIO_VOICE`, `VIDEO_WIDTH`, `VIDEO_HEIGHT`, `VIDEO_FPS`. Proposed: 1080, 1920, 30 (vertical, like Shorts). `ALIBABA_AUDIO_MODEL` already exists. `NUXT_ADD_DEBUG_LOGS` turns on trace logs.
- New dependencies: `playwright` and `vitest`. `ffmpeg` and `ffprobe` must be installed.
- Saved per run: the existing post files plus `video-script.json`, `narration/*.wav`, `storyboard.json` and the MP4. No `video-prompt.txt` is written.
- `post-with-animation.js --render-only <output-dir>` re-renders from the saved script, narration and storyboard, with no model calls.
- `post-with-animation.js` also supports `--social-post-only <output-dir>`, like `post-with-video.js`.
- Web UI: no change in this version, so the new script runs from the command line. Adding it to the UI goes in the backlog (builder's call).
- `post-with-video.js`, `video.js`, `generate-video.js` and the `post-video` skill stay as they are.

## Verification

- Unit tests (vitest): script and storyboard validation, timing, camera curves, caption timing, the voice request (with a stubbed network) and configuration coverage.
- Renderer: the same time gives the same frame twice; a short fixture storyboard produces an MP4 whose size, frame rate and duration are checked with `ffprobe`.
- Audio: the final file has an audio stream matching the video length, and does not clip.
- Unchanged scripts: `git diff` shows no change to `post-with-video.js` or `ui/`.
- **Look checkpoint:** after voice works, render a sample of about 10 seconds and get the user's opinion on the look **before** building the rest of the catalogue. Measure render time here, as it is unknown.
- **End to end:** run a copy of the queued prompt "Generate a didactic video on AI security." in `prompts-animation/pending/`. Inspect frames from the real MP4 and report visible problems. The user judges look and sound; the builder cannot listen to audio and must say so.

## Documentation

Update `README.md` and `docs/changes.md`; add `docs/user-guides/` (config, manual, features), `docs/index.md` and `docs/backlog.md` entries for pieces 2 and 3, the shared post-steps module and web UI support; record the renderer decision as an ADR in `web/docs/architecture/`.

## Left to the builder

Module boundaries within `video-engine/`, JSON field names, the drawings themselves, easing values, sound synthesis methods, retry details and frame transfer optimisations.
