# Backlog

## Reference calibration
- **Description:** measure 3–4 reference videos (frames, cuts, camera motion, narration structure, delivery) and replace the provisional values in `config/video/` and the video skills. See `master-prompt.md`, sections 2–8. Needs video files the user is permitted to use.
- **Value:** the narrative, camera and visual rules come from evidence.
- **Without it:** the style stays our own provisional one, with no claim of resemblance to the reference channel.

## Visual comparison and quality loop
- **Description:** compare rendered videos with the calibrated rules (contact sheets, motion and timing plots, a mismatch report). `master-prompt.md`, sections 11–12. Depends on calibration.
- **Value:** differences are found and fixed from evidence, not impressions.
- **Without it:** quality rests on someone watching each video.

## One shared module for the post steps
- **Description:** `post-common.js` is a copy of functions in `post-with-video.js`. Make the other pipelines import it. `tests/post-common.test.ts` fails if the copies drift.
- **Value:** a fix is made once.
- **Without it:** every change to the post steps must be made in several files.

## Web UI support for animated videos
- **Description:** add the pipeline as a prompt type in `ui/` (queue `prompts-animation/`, its log steps and options).
- **Value:** create and follow animated videos like the other types.
- **Without it:** the pipeline runs only from the command line.

## Word-level synchronisation
- **Description:** request word timestamps (documented for streaming speech only) and place cues and captions on the words.
- **Value:** visuals and captions land exactly on the words.
- **Without it:** each scene matches its narration exactly, but cues and captions inside a scene are placed proportionally and may be slightly early or late.

## First frame is nearly empty
- **Description:** the first frame shows only the caption because the opening scene fades in. Start with the title already visible.
- **Value:** a usable thumbnail.
- **Without it:** platforms that use the first frame show a blank image.

## Scene transitions without a gap
- **Description:** `fade` and `slide` bring in the new scene over the plain background; keep the previous scene visible underneath.
- **Value:** smoother editing.
- **Without it:** each scene change briefly empties the screen.

## Check the JavaScript files for undefined names
- **Description:** `npm run typecheck` does not check most root `.js` files. Add a check for undefined names and bad imports.
- **Value:** catches errors such as the missing import that broke image generation.
- **Without it:** such errors appear only when a script runs.

## Post step may write a video brief instead of an article
- **Description:** with a queued prompt such as "Generate a didactic video on AI security.", the shared post steps wrote a four-minute video production brief as `post.md`. The same steps are used by `post-with-video.js`. Tell the post writer to write an article about the topic, even when the prompt mentions a video.
- **Value:** `post.md` is always publishable.
- **Without it:** prompts must be worded as article requests, and a brief could be published by mistake.

## Retrying a failed run repeats paid requests
- **Description:** resume from the saved post, script and narration instead of starting again.
- **Value:** saves time and API cost.
- **Without it:** a failure late in the run repeats every chat and speech request.
