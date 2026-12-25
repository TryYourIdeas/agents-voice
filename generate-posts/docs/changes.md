# Changes

- 2026-10-18: Added `ui/`, a Nuxt UI to create prompts for post (image), post (video) and tip (image), run the matching pipeline with its options, and follow progress live.
- 2026-10-18: UI can run queued prompts as well as resume interrupted prompts (left in `in-progress/`) and lists the output of every prompt a run handled.
- 2026-11-25: Added `list-models.ts`, which lists the models available to the configured Alibaba API key.
- 2026-11-25: Converted the pipeline scripts, `list-models.ts` and the UI test fixtures from CommonJS to ES modules.
- 2026-11-25: Video generation now reads the model, generation path and task status path from `.env` (`ALIBABA_VIDEO_MODEL`, `ALIBABA_VIDEO_GENERATION_PATH`, `ALIBABA_VIDEO_GENERATION_TASK_STATUS_PATH`) instead of a hardcoded model and the old variable names.
- 2026-11-25: Added `test-anthropic.ts`, which tests the Anthropic-compatible API (message, streaming, tool use) with the Anthropic SDK.
- 2026-11-29: Fixed image generation failing with `chatDispatcher is not defined` (missing import in `image.js`); removed duplicate image variable rows from the README.
- 2026-11-29: Added `post-with-animation.js`, which makes a post with a narrated, didactic SVG animation (voice from `ALIBABA_AUDIO_MODEL`, captions, sound effects and music), with the `video-script` and `video-storyboard` skills, the `video-engine/` renderer, tests, and user guides.
- 2026-11-29: Moved the animation characters to `assets/characters/`, with their descriptions, a usage guide and a reference sheet, so other animations can reuse them.
- 2026-11-30: Made scene changes in animated videos fluid: the old scene now stays on screen while the new one fades or slides in (500 ms), and the `video-storyboard` prompt carries people and things from beat to beat, opens each beat on a picture and keeps hard cuts for unchanged pictures.
- 2026-11-30: Added a red `malicious-email` picture to animated videos, so that an email carrying an attack stands out from normal emails.
- 2026-11-30: Added TryYourIdeas branding to animated videos: the logo and name at the top left of every scene, and an ending where the logo moves to the centre while the voice says "Follow TryYourIdeas.com for more tips on AI." Settings are in `config/video/brand.json`.
- 2026-12-24: Moved the generation steps to `generation/` (one module each) and added the MCP server `mcp/`. Changes in behaviour: `fetch_url` refuses local and private addresses; all pipelines ask for a final answer without tools when the tool budget ends; a bad image style reply in the tip pipeline now gives the serious style.
