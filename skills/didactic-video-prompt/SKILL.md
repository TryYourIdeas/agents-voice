---
name: didactic-video-prompt
description: Rewrites and improves a prompt for an AI video generator (Sora, Veo, Runway, Kling, Luma, Pika, Hailuo, etc.) so the resulting video is as didactic as possible — teaching one clear idea step by step — and rendered in a clean illustration style (2D explainer / hand-drawn / flat vector look). Use this skill whenever the user shares a video prompt and asks to improve, enhance, rewrite, expand, or optimize it, or asks for an "educational", "explainer", "illustrated", or "animated" version of a video idea — even if they just paste a rough idea like "a video about how volcanoes work" and ask to make it better. Also use it when the user wants a video prompt for teaching, classes, training, or science communication.
---

# Didactic Illustrated Video Prompt Enhancer

Turn a user's rough video prompt into a production-ready prompt that makes the video model produce a **clear, teachable, illustrated explainer**. The goal is that a viewer with no prior knowledge understands the idea after watching, and that every frame looks like a clean, intentional illustration rather than photorealistic footage.

## Why this works the way it does

Video models follow concrete visual instructions far better than abstract goals. "Make it educational" does almost nothing; "a labeled arrow appears pointing to the magma chamber while the camera slowly zooms in" does a lot. So the job is to translate *didactic intent* into *specific, filmable visual events*, and to translate *illustration style* into *specific rendering vocabulary*.

Video models also struggle with long legible text, fast chaotic motion, and too many things happening at once. Good teaching has the same enemies. That overlap is the core design principle: one idea per beat, calm motion, minimal short labels, progressive reveal.

## Workflow

### 1. Understand the original prompt

Before rewriting, identify:

- **The subject** — what the video is about. Preserve it; never swap the user's topic for a different one.
- **The learning goal** — the single idea a viewer should walk away with. If the prompt doesn't state one, infer the most natural one (e.g. "volcano" → how pressure from magma causes an eruption).
- **Constraints the user gave** — duration, aspect ratio, target tool, audience age, language, characters, colors, mood. Keep all of them; they override the defaults below.
- **Non-educational prompts** — if the prompt is purely entertainment ("a cat skateboarding"), keep the subject and find the teachable angle inside it (balance, center of gravity, friction). Mention in your notes which angle you picked so the user can redirect.

If the prompt is so vague that the topic itself is unclear, ask one short question. Otherwise proceed and state assumptions in the notes — a good draft is more useful than a questionnaire.

### 2. Design the teaching arc

Structure the video as a short lesson. For a typical 5–20 second generation, use 2–4 beats; for longer or multi-clip videos, use more. A reliable arc:

1. **Hook / context** — show the thing as a whole, simply, so the viewer knows what we're looking at.
2. **Break it down** — reveal the parts or the mechanism one step at a time (cutaway, exploded view, zoom into the inside).
3. **Show cause → effect** — animate the process so the viewer sees *why* something happens, not just *that* it happens.
4. **Recap** — return to the whole with the key parts still highlighted, so the idea consolidates.

Scale this to the duration: a 5-second clip might only fit "whole → cutaway with one process animated". Don't cram; a cramped lesson teaches nothing.

### 3. Apply didactic visual devices

Choose the devices that fit the topic (not all of them every time):

- **Progressive reveal** — elements appear one at a time, in the order they should be understood.
- **Cutaways and cross-sections** — show hidden insides (a heart, an engine, the Earth's layers).
- **Exploded views** — parts separate slightly so each is visible, then reassemble.
- **Arrows and motion paths** — show flow, direction, force, or sequence.
- **Highlight and dim** — the element being explained glows or is saturated while the rest dims.
- **Color coding** — each concept keeps a consistent color throughout (e.g. oxygen = blue, CO₂ = orange). State the mapping explicitly in the prompt.
- **Scale shifts** — smooth zoom from macro to micro (tree → leaf → cell → chloroplast).
- **Side-by-side comparisons** — before/after, correct/incorrect, A vs B.
- **Visual analogies** — a relatable metaphor drawn alongside the real thing (blood vessels as highways), clearly shown as an analogy.
- **Simple counters or diagrams** — a bar filling up, a thermometer rising, a timeline advancing.

**On-screen text:** video models often garble text. Keep labels to 1–3 words, few per frame, large and high-contrast. For anything longer, suggest in the notes adding text in editing afterward. If the user's tool supports audio (e.g. Veo 3), a short calm narration line per beat is a strong didactic tool — include it in quotes.

### 4. Specify the illustration style

Default to a clean 2D educational illustration look unless the user asked for a specific style (in which case adapt it, keeping it illustrated rather than photographic). Useful vocabulary:

- **Rendering:** flat 2D vector illustration, clean consistent line work, smooth shapes, subtle soft shading or none, textbook / infographic clarity.
- **Variants to offer if fitting:** hand-drawn whiteboard animation, paper cut-out, soft watercolor-textured children's book, isometric diagram, chalkboard sketch, motion-graphics explainer.
- **Palette:** limited harmonious palette (4–6 colors), high contrast between subject and background, reserved accent color for whatever is being explained.
- **Background:** plain or softly textured, uncluttered, so attention stays on the subject.
- **Motion:** smooth, deliberate, easy-to-follow animation; elements ease in and out; no shaky camera, no rapid cuts.
- **Camera:** mostly static or slow pans and zooms; frame the subject centrally with breathing room for labels.
- **Consistency:** same style, palette, and character design across all beats.

Also include a brief exclusion line, since models drift toward realism and clutter: e.g. "no photorealism, no live-action footage, no cluttered backgrounds, no fast chaotic motion, no long paragraphs of text."

### 5. Keep it accurate

A didactic video that teaches something wrong is worse than a vague one. Make sure the process, order of steps, labels, and proportions described in the prompt are factually correct. Simplify, but don't distort; if a simplification is significant (e.g. Bohr-model atom), it's fine, but don't invent mechanisms.

### 6. Fit the target tool

- If the user names a tool or duration, respect its practical limits (short clips need fewer beats; some tools prefer one dense paragraph, others handle timestamped shot lists).
- If no tool is named, write a tool-agnostic prompt: a structured shot-by-shot version plus a condensed single-paragraph version for tools with character limits.
- Write the prompt in the language the user wrote their original prompt in, unless they ask otherwise. (Most video models understand English best; if the user writes in another language, you may mention in the notes that an English version can give better results and offer it.)

## Output format

Respond with these parts:

**1. Improved prompt (structured)** — in a code block so it's easy to copy:

```
TITLE: [short title]
LEARNING GOAL: [the one idea the viewer should understand]
STYLE: [illustration style, palette with color-coding, background, motion, camera]
DURATION / FORMAT: [if known or sensible default, e.g. ~10s, 16:9]

SHOT 1 (0–3s) — [beat name]: [concrete visual description: what appears, how it moves, which labels/arrows/highlights, camera]
SHOT 2 (3–6s) — [beat name]: ...
SHOT 3 (6–10s) — [beat name]: ...

[NARRATION, only if tool supports audio: short line per shot]
AVOID: [exclusions]
```

**2. Condensed version** — one dense paragraph (roughly 80–150 words) for tools that want a single prompt, in a code block.

**3. Notes** — 2–4 short sentences: the learning angle chosen, key assumptions made, and any tips (e.g. adding longer text in post, trying a different illustration variant). Keep this brief; the prompt is the deliverable.

## Example

**Original prompt:** "a video of photosynthesis"

**Improved prompt (structured):**

```
TITLE: How a Leaf Makes Food
LEARNING GOAL: Plants use sunlight, water, and carbon dioxide to make sugar and release oxygen.
STYLE: Flat 2D vector educational illustration, clean line work, soft minimal shading, textbook clarity. Limited palette: leaf greens, warm yellow sunlight, blue for water, grey-orange for CO₂, light cyan for oxygen, pale cream background. Smooth eased animation, slow camera, uncluttered composition, consistent style throughout.
DURATION / FORMAT: ~12s, 16:9

SHOT 1 (0–3s) — The whole plant: A simple illustrated plant in soil under a stylized yellow sun. Camera static, plant centered. A short label "Leaf" fades in next to one leaf.
SHOT 2 (3–7s) — The ingredients: Three colored arrows appear one at a time: yellow sunlight rays into the leaf (label "Light"), blue droplets rising from the roots through the stem (label "Water"), grey-orange CO₂ bubbles drifting into the leaf from the air (label "CO₂"). The rest of the plant dims slightly so the arrows stand out.
SHOT 3 (7–10s) — Inside the leaf: Slow zoom into the leaf revealing a simplified cross-section with glowing green chloroplasts. The three colored inputs flow into a chloroplast, which pulses gently.
SHOT 4 (10–12s) — The results: Zoom back out to the whole plant. Light-cyan oxygen bubbles float out of the leaf (label "O₂") and a small sugar-cube icon appears inside the stem (label "Sugar"). All labels remain visible as a recap.

AVOID: photorealism, live-action footage, busy backgrounds, fast cuts, shaky camera, long sentences of on-screen text.
```

**Condensed version:**

```
Flat 2D vector educational illustration explaining photosynthesis, clean line work, limited palette on a pale cream background, smooth slow animation. A simple plant under a yellow sun; one at a time, a yellow sunlight arrow enters the leaf, blue water droplets rise from the roots, and grey-orange CO₂ bubbles drift into the leaf, each with a short label. The camera slowly zooms into a cross-section of the leaf showing glowing green chloroplasts absorbing the three inputs. Zoom back out as light-cyan oxygen bubbles float away (label "O₂") and a sugar icon appears in the stem. Clear, textbook-style, progressive reveal, uncluttered. No photorealism, no fast cuts, no long text.
```

**Notes:** Chose "inputs → chloroplast → outputs" as the learning angle and assumed a ~12s clip. Labels are kept to one word so the model can render them; add a caption with the chemical equation in editing if you want it. For younger audiences, try a watercolor children's-book variant.
