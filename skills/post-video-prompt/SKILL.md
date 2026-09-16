---
name: post-video
role: video-prompt
description: Turn a post (blog post, LinkedIn/X/Instagram post, newsletter, article, announcement) into a ready-to-paste text-to-video prompt for a short (10 seconds or less) 16:9 clip that captures the post's core idea, to feed into a video generation model (Wan, Sora, Veo, Runway, Kling, Luma, Pika, Hailuo, etc.). Use this skill whenever the user shares or links a post and wants a video prompt, teaser-clip idea, or "a prompt to generate a video for this", even if they don't say "10 seconds" or name a model. Also use it when the user wants several video prompt options for a post or wants to tweak a video prompt made earlier.
---

# Post Video Prompt (10s, 16:9)

Read a post, find the single idea worth animating, and write a prompt that another video model can turn into a strong short clip. This skill does not generate or render the video; the prompt is the deliverable.

The video's job is the same as a cover image, plus motion: make someone scrolling a feed stop and *get* the post's point in a few seconds, before they've read a word. Video models can't read the post, though: they only see the prompt. The core of the work is translating an abstract message into one concrete, filmable scene with clear motion, described in plain visual language.

## 1. Get the post

- Pasted text: use it directly.
- A URL: fetch it and work from the main body, not nav or comments.
- An uploaded file: read it.
- Nothing yet: ask the user to paste the post or share the link.

If the user gives style hints (brand colors, "minimal", "3D", "live-action", "no people") or names a target model/duration, those override the defaults here.

## 2. Build a visual brief (in your head, not in the reply)

1. **Core message** in one sentence. What should a viewer feel or understand?
2. **Tone**: serious, hopeful, playful, urgent, technical, reflective.
3. **Three visual metaphors**, then pick the strongest — same discipline as picking an illustration metaphor, but choose the one whose *motion* tells the story, not just its composition. A metaphor that only works as a static pose is the wrong pick for video.
   - Post about burnout recovery → a phone battery icon slowly refilling with small green leaves sprouting one by one, not a tired person sighing at a desk.
   - Post about shipping faster by cutting scope → a tangled knot of thread being snipped by scissors, the freed thread instantly springing straight and taut.
   - Post about compounding small habits → a single domino tipping and the chain accelerating faster with each subsequent piece.
4. **Drawability and animatability check**: could a model that has never seen the post render this from a description alone, and does something in the frame visibly *change* over the clip? If the metaphor is a static tableau with nothing moving, add one clear motion beat (something grows, falls, opens, flows, assembles, or reveals).

## 3. Design the motion arc

A clip this short (≤10s) only has room for one idea and one motion beat, not a multi-scene story. Pick one arc shape:

- **Reveal**: the frame starts ambiguous or partial and resolves into the point (camera pulls back, an object unfolds, fog clears).
- **Transformation**: the subject changes state on screen (broken → whole, empty → full, tangled → straight, small → large).
- **Escalation**: a small action repeats and builds (one domino falls, then a chain; one drop lands, then a rhythm).
- **Cause → effect**: one clear trigger produces one clear visible result, shown in sequence.

State where the clip starts and where it ends; the model needs both anchors, not just a vibe. Keep camera work simple and deliberate — a slow push-in, a gentle pan, or a static frame with the subject animating — since fast cuts and chaotic camera moves rarely survive current video models intact.

## 4. Write the prompt

Write one flowing descriptive paragraph, roughly 60 to 130 words, in English (video models follow English best, even when the post is in another language). Order matters, since models weight the beginning most heavily:

1. **Medium and style**: default is "Flat vector motion-graphics illustration" with clean shapes and minimal detail, unless the post's brand or the user asks for something else (live-action, 3D render, stop-motion, watercolor).
2. **Opening frame**: what's on screen at second 0 — subject, position, background.
3. **The motion**: the one arc from step 3, described as a sequence of visible events ("then", "as it does this", "revealing").
4. **Camera**: static, slow push-in, slow pan — pick one, don't combine more than two moves.
5. **Composition**: 16:9, single centered focal point, generous empty space around the edges, simple uncluttered background.
6. **Color palette**: 3 to 5 colors by name, matched to the tone, with the accent color on whatever the eye should follow.
7. **Mood, lighting, pacing**: a few words ("calm, optimistic, soft even lighting, smooth eased motion").
8. **Duration**: state the target length explicitly, e.g. "10 seconds", so the model paces the motion to fill it rather than rushing or padding.
9. **Exclusions**: end with "no on-screen text, no logos, no watermark, no shaky camera, no fast cuts." Video models garble text worse than image models, and jump cuts fragment a clip this short.

Wording that keeps outputs clean:

- **Describe what's visible and what changes, not what it means.** "A tangled knot of thread snips apart and springs straight" works; "representing the relief of simplicity" is ignored or produces clutter.
- **Name one motion, not several unrelated ones.** A model asked to animate three separate things in 10 seconds usually renders none of them clearly.
- **Avoid words that invite on-screen text**: sign, poster, headline, label, screen showing code, chart with numbers. Replace with visual equivalents ("a screen filled with abstract colored lines pulsing").
- **Keep people generic** ("a small stylized figure", "a person seen from behind") and never name real people. Don't request brand logos, app icons, or known characters; use a generic object instead.
- **Don't name living artists or specific film directors.** Describe the visual style you want instead ("bold flat shapes, subtle grain, mid-century palette").
- **Keep heavy topics gentle** (grief, layoffs, illness): symbolic, slow-moving imagery like a single light steadily brightening in a window, a door easing open, a seedling unfurling.

## 5. Deliver

Reply in the user's language, but keep the prompt itself in English unless the user asks otherwise. Use this format, and keep commentary brief:

**Concept:** one sentence naming the metaphor, its motion arc, and why it fits the post.

```
<the prompt paragraph>
```

**Duration:** 10 seconds (or the user's requested length, if shorter)
**Aspect ratio:** 16:9

Then offer one quick variation, such as a different metaphor or a different motion arc for the same metaphor.

### When the user asks for options

Give up to 3 prompts that differ in **metaphor or motion arc**, not just color or style, each with its own one-line concept.
