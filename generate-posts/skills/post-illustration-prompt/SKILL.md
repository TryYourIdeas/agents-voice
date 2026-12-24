---
name: post-illustration
role: image-prompt
category: image-prompt
description: Turn a post (blog post, LinkedIn/X/Instagram post, newsletter, article, announcement) into a ready-to-paste text-to-image prompt for a 512x512 illustration that captures the post's core idea, to feed into an image generation model (Midjourney, DALL-E / GPT Image, Imagen, Flux, Stable Diffusion, etc.). Use this skill whenever the user shares or links a post and wants an image prompt, illustration prompt, cover/thumbnail/featured-image idea, or "a prompt to generate a picture for this", even if they don't say "512x512" or name a model. Also use it when the user wants several prompt options for a post or wants to tweak a prompt made earlier.
---

# Post Illustration Prompt (512x512)

Read a post, find the single idea worth illustrating, and write a prompt that another image model can turn into a strong 512x512 illustration. This skill does not generate or render the image; the prompt is the deliverable.

The illustration's job is to make someone scrolling a feed stop and *get* the post's point before reading it. Image models can't read the post, though: they only see the prompt. So the core of the work is translating an abstract message into a concrete, drawable scene, described in plain visual language.

## 1. Get the post

- Pasted text: use it directly.
- A URL: fetch it with web_fetch and work from the main body, not nav or comments.
- An uploaded file: read it (see the file-reading skill if its content isn't in context).
- Nothing yet: ask the user to paste the post or share the link.

If the user gives style hints (brand colors, "minimal", "3D", "watercolor", "dark background") or names a target model, those override the defaults here.

## 2. Build a visual brief (in your head, not in the reply)

1. **Core message** in one sentence. What should a reader feel or understand?
2. **Tone**: serious, hopeful, playful, urgent, technical, reflective.
3. **Three visual metaphors**, then pick the strongest. Prefer a concrete scene or object that embodies the idea over a literal picture of the topic, because literal pictures of topics ("a person working on a laptop") are the generic stock images the feed is already full of.
   - Post about burnout recovery → a phone battery icon slowly refilling with small green leaves, not a tired person at a desk.
   - Post about deleting code to make an app faster → scissors snipping a tangled knot of thread into one clean straight line.
   - Post about hiring for culture fit → one puzzle piece in a different color that still completes the puzzle.
4. **Drawability check**: could a model that has never seen the post draw this from a description alone? If the metaphor relies on an idea rather than objects ("the concept of trust"), make it more concrete.

## 3. Write the prompt

Write one flowing descriptive paragraph, roughly 50 to 110 words, in English (image models follow English best, even when the post is in another language). Order matters, since most models weight the beginning most heavily:

1. **Medium and style**: default is "Flat vector editorial illustration" with clean shapes and minimal detail.
2. **Main subject and action**: the chosen metaphor, described physically (shapes, materials, positions, what's happening).
3. **Supporting elements**: 2 or 3 small details that add life or context, never more.
4. **Composition**: square 1:1 format, single centered focal point, generous empty space around the edges, simple uncluttered background. Platforms crop thumbnails into circles, and 512px images are viewed small, so bold shapes and a clear silhouette matter more than detail.
5. **Color palette**: 3 to 5 colors by name, matched to the tone (e.g. "warm cream background, deep navy, coral accent"). Name the accent color on the focal object so it stands out.
6. **Mood and lighting**: a few words ("calm, optimistic, soft even lighting").
7. **Exclusions**: end with "no text, no letters, no logos, no watermark." Image models turn anything text-like into garbled lettering.

Wording that keeps outputs clean:

- **Describe what's visible, not what it means.** "Scissors cutting a tangled thread into a straight line" works; "representing the value of simplicity" is ignored or produces clutter.
- **Avoid words that invite text**: sign, poster, headline, label, book cover, screen showing code, chart with numbers. Replace them with visual equivalents ("a screen filled with abstract colored lines", "a bar chart with plain bars").
- **Keep people generic** ("a small stylized figure", "a person seen from behind") and never name real people. Don't ask for brand logos, app icons, or known characters, even if the post is about that brand; use a generic object instead (a phone, a chat bubble, a box with a spark).
- **Don't name living artists.** Describe the style you want instead ("bold flat shapes, subtle grain texture, mid-century palette").
- **Keep heavy topics gentle** (grief, layoffs, illness): symbolic imagery like a single light in a window, an open door, a seedling.

## 4. Deliver

Reply in the user's language, but keep the prompt itself in English unless the user asks otherwise. Use this format, and keep commentary brief:

**Concept:** one sentence naming the metaphor and why it fits the post.

```
<the prompt paragraph>
```

**Negative prompt** (for models with a separate field, like Stable Diffusion or Flux): `text, letters, words, logo, watermark, signature, blurry, cluttered background, photorealistic, extra limbs`

**Size:** 512x512 (1:1)

Then offer one quick variation, such as a different metaphor or style.

### When the user names a model

Adapt the same prompt lightly instead of rewriting it:

- **Midjourney**: append `--ar 1:1 --no text, letters, logo` and drop the "no text" sentence from the paragraph. Midjourney has no 512 setting; mention the user can downscale.
- **DALL-E / GPT Image / Imagen / Gemini**: keep the natural paragraph; size is set in the API or app, so note the closest square size if 512x512 isn't offered.
- **Stable Diffusion / Flux**: keep the paragraph plus the negative prompt; 512x512 is a native size for SD 1.5, while SDXL and Flux produce better results at 1024x1024 downscaled to 512.

### When the user asks for options

Give up to 3 prompts that differ in **metaphor**, not just color or style, each with its own one-line concept.
