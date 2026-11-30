# Manual: animated videos

Before the first run, set up [`config.md`](config.md).

## Make a post with an animated video

1. Create a text file with your idea in `prompts-animation/pending/`, for example `ai-security.md`. Say what the **post** should be about. The video is made from the finished post, so a prompt such as "Write an article about prompt injection in email assistants" works better than "Generate a video about AI security": the second can make the post step write a video production brief instead of an article.
2. Run:
   ```
   node post-with-animation.js
   ```
3. Follow the steps in the terminal. The prompt moves to `in-progress/`, then to `done/`.
4. Find the results in `prompts-animation/output/<file name>/`:

| File | Content |
|---|---|
| `post.md`, `metadata.json`, `post-for-social-networks.md` | The article, its title and slug, and the social version |
| `video-script.json` | The narration, one entry per story beat |
| `narration/<beat>.wav` | The voice for each beat |
| `narration/_outro.wav` | The voice for the closing "Follow TryYourIdeas.com" line |
| `storyboard.json` | The scene, characters, camera move and cues of each beat |
| `video-<timestamp>.mp4` | The finished video |

5. **Watch the video with sound before publishing it.** The code checks structure and layout, not whether the pictures explain the words well, and not how it sounds. Check the facts in the post and narration too.

The pipeline does not publish anything.

```mermaid
sequenceDiagram
  participant You
  participant Script as post-with-animation.js
  participant Chat as Chat model
  participant Voice as Speech model
  participant Render as Renderer (Chromium + ffmpeg)
  You->>Script: queued prompt
  Script->>Chat: write the post
  Script->>Chat: narration script (checked, up to 3 tries)
  Script->>Voice: speak each beat, then the closing line
  Note over Script: speech length sets scene length
  Script->>Chat: storyboard (checked, up to 3 tries)
  Script->>Render: draw the frames
  Script->>Render: add music and sound, then the voice
  Script->>Chat: social post
  Script-->>You: post and video
```

## What it looks like
Frames from a real run:

| Workflow | Chat | Comparison | Shield |
|---|---|---|---|
| ![Workflow](images/workflow.png) | ![Chat](images/chat.png) | ![Comparison](images/comparison.png) | ![Shield](images/shield.png) |

## Branding
Every video gets the TryYourIdeas logo at the top left and ends with the logo moving to the centre as the voice says "Follow TryYourIdeas.com for more tips on AI." You do not need to ask for it in a prompt. The caption shows the web address as written; the voice is sent "Try Your Ideas dot com" so that it is pronounced clearly. The closing line is in English, whatever the language of the post. Change it in `config/video/brand.json`.

## When a run fails
The prompt stays in `prompts-animation/in-progress/` and no half-written video is left. Fix the cause and run the command again; **the whole prompt is processed again**, including the paid post and speech requests.

## Change a video and render it again
Edit `storyboard.json` (or colours and timing in `config/video/style.json`), then:

```
node post-with-animation.js --render-only prompts-animation/output/ai-security.md
```

This makes no API calls and adds a new `video-<timestamp>.mp4`. The one exception: if the folder has no `narration/_outro.wav`, the closing line is spoken once (one paid speech request) and saved. If you change the spoken line in `config/video/brand.json` or the voice, delete that file to record it again. The edited files are checked against the same rules, and errors name the problem. It uses the saved voice: if you change the narration text, the voice does not change.

## Rewrite only the social post
```
node post-with-animation.js --social-post-only prompts-animation/output/ai-security.md
```

## Render a sample
`node video-engine/render-sample.ts output/sample` makes a short video from a fixed script, to judge a voice or a style change. It makes three speech requests.
