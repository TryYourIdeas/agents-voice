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

## Stronger camera movement
- **Description:** leave more margin around each drawing, or allow limited cropping of empty space, so camera moves are not cancelled by the rule that nothing may be cropped or pushed behind the captions (`video-engine/stage/camera.ts`). In the final review, `reveal` matched `pull-out` in 11 of 14 cases, `push-in` reached only 1.05–1.10, and one pan moved 16 px.
- **Value:** shots differ visibly from each other, as the camera language intends.
- **Without it:** many beats look like the same gentle zoom, even though the storyboard names different moves.

## Check the video tools before the paid steps
- **Description:** check that `ffmpeg`, `ffprobe` and the Playwright Chromium are present when `post-with-animation.js` starts.
- **Value:** a missing tool is reported before any API call.
- **Without it:** on a new machine the failure comes after paid requests, and a missing `ffprobe` is reported as a narration error.

## Accept more shapes of model reply
- **Description:** in `video-engine/llm.ts`, accept a JSON fence with trailing spaces or Windows line endings, and with several fenced blocks use the one that parses.
- **Value:** fewer paid retries.
- **Without it:** a valid reply in one of these shapes is retried, and three in a row fail the run.

## Clean up after an interrupted audio mix
- **Description:** remove leftover `partial-*`, `silent.mp4*`, `bed.wav`, `sfx.wav` and `synth-bed.wav` files when assembly starts.
- **Value:** the output folder holds only finished files.
- **Without it:** stopping a run during the mix can probably leave these behind (not reproduced). The truncated video is named `partial-video-*.mp4`.

## Clearer error for an unreadable speech reply
- **Description:** when the speech service answers with success but not JSON, say so instead of showing the parser's message (`video-engine/voice.ts`).
- **Value:** quicker diagnosis.
- **Without it:** the error names the beat but not the cause.

## Small drawing defects
- **Description:** scale the whole shield crack path with the frame size (`video-engine/stage/scenes/shield-attack.ts`), and enlarge the document pipeline and short link labels in landscape (22–30 px at 1920x1080).
- **Value:** correct drawing at any size, and easier reading.
- **Without it:** the crack is slightly wrong at sizes other than 1080p, and some landscape labels are small.

## Move carried things between scenes
- **Description:** when a person or thing is in two beats in a row, move and resize it from its old place to its new one during the change, instead of fading it out in one place and in at another (`video-engine/stage/main.ts`).
- **Value:** the video reads as one continuous picture, with no double images during a change.
- **Without it:** halfway through a fade both pictures show at once, with labels over each other, and carried things seem to jump.
