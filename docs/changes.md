# Changes

- 2026-10-18: Added `ui/`, a Nuxt UI to create prompts for post (image), post (video) and tip (image), run the matching pipeline with its options, and follow progress live.
- 2026-10-18: UI can run queued prompts as well as resume interrupted prompts (left in `in-progress/`) and lists the output of every prompt a run handled.
- 2026-11-25: Added `list-models.ts`, which lists the models available to the configured Alibaba API key.
- 2026-11-25: Converted the pipeline scripts, `list-models.ts` and the UI test fixtures from CommonJS to ES modules.
- 2026-11-25: Video generation now reads the model, generation path and task status path from `.env` (`ALIBABA_VIDEO_MODEL`, `ALIBABA_VIDEO_GENERATION_PATH`, `ALIBABA_VIDEO_GENERATION_TASK_STATUS_PATH`) instead of a hardcoded model and the old variable names.
- 2026-11-25: Added `test-anthropic.ts`, which tests the Anthropic-compatible API (message, streaming, tool use) with the Anthropic SDK.
- 2026-11-29: Fixed image generation failing with `chatDispatcher is not defined` (missing import in `image.js`); removed duplicate image variable rows from the README.
