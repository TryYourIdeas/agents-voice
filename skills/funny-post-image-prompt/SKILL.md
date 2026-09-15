---
name: funny-post-image-prompt
description: Reads a post (LinkedIn, X/Twitter, Instagram, Facebook, blog post, newsletter, article, announcement) and writes a ready-to-paste prompt for an AI image generator (Midjourney, ChatGPT/DALL·E, Gemini/Imagen, Ideogram, Flux, Firefly, etc.) that produces a funny, illustration-style image built around the post's main idea. Use this skill whenever the user shares or pastes a post and asks for an image prompt, a funny/humorous/witty visual idea, a cartoon or meme-style concept, or "a prompt to generate an image for this post" — even if they only say "give me a prompt for a fun picture to go with this". Use it when the deliverable is the prompt text for another tool, not when the user wants Claude to draw the image itself.
---

# Funny Illustrated Image Prompt from a Post

Turn a post into a prompt that makes an image generator produce a **funny illustration that captures the post's main idea at a glance**. The image should make someone scrolling stop, smile, and immediately get what the post is about.

## Why this works the way it does

Image models are literal: "make it funny" produces generic clip-art with a surprised face. Humor comes from a specific **visual joke** — a concrete scene with a twist — so the real work is inventing the joke first, then describing it precisely. The joke must also serve the post: if someone laughs but can't connect the image to the message, the image failed.

Image models also garble text, lose focus with too many elements, and drift toward photorealism. Good single-panel cartoons have the same constraints: one scene, one gag, few words, a clear focal point. Design with that overlap in mind.

## Workflow

### 1. Extract the main idea

Read the whole post and write down, for yourself:

- **Core message** in one sentence (e.g. "Most meetings could be replaced by a short written update").
- **Tension or pain point** the post is reacting to — humor usually lives here.
- **Audience and platform** — a LinkedIn post for executives needs workplace-safe wit; a personal Instagram post can be sillier.
- **Tone of the post** — if the topic is serious (layoffs, illness, grief, tragedy), humor can easily feel dismissive. Use gentle, warm humor aimed at the situation rather than at the people affected, or tell the user a funny image may not fit and offer a light, uplifting concept instead.

If the post has several ideas, pick the one that is clearly central (usually the opening hook or the conclusion), and mention in the notes which one you chose.

### 2. Brainstorm visual jokes

Generate several ideas quickly, then pick the strongest. Humor techniques that translate well into a single image:

- **Literal metaphor** — draw a figure of speech literally ("drowning in emails" → a person snorkeling through a sea of envelopes).
- **Exaggeration** — push the pain point to absurd scale (a to-do list unrolling out the door and down the street).
- **Absurd juxtaposition** — put the topic in a wildly wrong setting (a knight in armor defending a castle made of sticky notes).
- **Role reversal** — the tool becomes the boss (a coffee machine giving a performance review to a tired employee).
- **Anthropomorphism** — give feelings to objects or concepts (a stressed calendar sweating while meetings pile on top of it).
- **Deadpan contrast** — calm character, chaotic surroundings (someone sipping tea while the office is on fire, "everything is fine" energy — expressed visually, not with the copyrighted meme character).
- **Expectation vs. reality** — a two-part split image.
- **Scale mismatch** — a tiny person facing a giant version of the problem.

Pick the idea that is (a) instantly readable without the post, (b) clearly connected to the core message, and (c) drawable as one clear scene. Simple beats clever.

### 3. Keep the humor kind and safe

The goal is a smile that makes the author look good, so:

- Punch at situations, habits, and universal frustrations — not at groups of people, stereotypes, body types, or identities.
- Don't depict real, identifiable people (including the post author, unless the user explicitly wants a generic character inspired by them), and don't request recognizable celebrities or politicians.
- Don't use copyrighted characters, mascots, famous meme templates, or brand logos. Invent original characters and generic objects instead — this also avoids images the user can't legally post.
- Keep it workplace-appropriate for professional platforms.

### 4. Specify the illustration style

Default to a clean, expressive cartoon look unless the user or the post's brand suggests something else. Useful vocabulary:

- **Rendering:** flat 2D vector cartoon illustration, bold clean outlines, simple shapes, expressive exaggerated faces and body language, minimal soft shading.
- **Variants to suggest when fitting:** New Yorker–style single-panel ink cartoon, hand-drawn doodle, retro 1950s advertisement illustration, children's-book watercolor, isometric office scene, sticker/emoji style, comic-strip panel.
- **Palette:** limited bright palette (4–6 colors), one accent color on the punchline element so the eye lands on the joke.
- **Composition:** one clear focal point, the gag centered, plain or simple background, generous empty space (useful if the user wants to add a caption later).
- **Expressions:** exaggerated emotions carry most of the humor — describe them explicitly (wide-eyed panic, smug grin, thousand-yard stare).

Add an exclusion line: "no photorealism, no clutter, no extra text, no logos, no watermark" (adjust to the concept).

### 5. Handle text carefully

Image models often misspell words. Prefer jokes that work with **no text at all**. If a word is essential, keep it to 1–3 short words in quotes (Ideogram and recent GPT/Gemini image models handle this best). Longer captions should be suggested in the notes to add afterwards in an editor or as the post's caption.

### 6. Fit the platform and tool

- **Aspect ratio defaults:** LinkedIn / Facebook feed 1:1 or 4:5; Instagram 4:5 or 1:1; X/Twitter 16:9; blog or article header 16:9; stories/reels 9:16. Use what the user asks for if they say.
- If the user names a tool, use its conventions (e.g. for Midjourney append parameters like `--ar 4:5`; for ChatGPT/Gemini write natural full sentences). If no tool is named, write a tool-agnostic natural-language prompt.
- Write the explanation in the language the user writes in. Write the prompt itself in the post's language unless the user asks otherwise; if it's not English, briefly mention that an English version often gives more reliable results and include one if the concept depends on subtle wording.

## Output format

Respond with these parts:

**1. Main idea** — one sentence with the core message you built the image around.

**2. The joke** — one sentence describing the visual gag in plain words.

**3. Image prompt** — in a code block, ready to paste. Structure it as a single rich paragraph (roughly 60–130 words) that covers, in this order: style → scene and characters → the punchline detail → expressions → composition and palette → aspect ratio → exclusions.

**4. Alternative concepts** — two more joke ideas in one line each, using different humor techniques, so the user can pick another direction. Don't write full prompts for these unless asked.

**5. Notes** — 1–3 short sentences only if useful: caption suggestion to pair with the image, text to add in post-editing, or a style variant to try.

Keep the whole response tight; the prompt is the deliverable.

## Example

**Post (LinkedIn):** "Hot take: 80% of our meetings could have been a 3-line email. We tried a 'no-meeting Wednesday' for a month and shipped more than in the previous quarter. Protect your team's focus time."

**Main idea:** Too many meetings kill focus; protecting deep-work time makes teams far more productive.

**The joke:** An office worker barricades their desk like a medieval fortress while an army of tiny calendar invites with angry faces lays siege to it.

**Image prompt:**

```
Flat 2D vector cartoon illustration with bold clean outlines and expressive characters. A determined office worker sits at a desk turned into a tiny medieval fortress, with walls made of stacked laptops and a drawbridge made from a keyboard, wearing noise-cancelling headphones like a knight's helmet. Outside the walls, a swarm of small angry calendar-invite creatures with little legs and furious faces charge with ladders and tiny battering rams. The worker calmly types with a focused, heroic expression. A small flag on the tower shows a simple crossed-out clock icon. Centered composition, plain light background, limited palette of navy, warm yellow, coral red accents on the invites, white. Aspect ratio 1:1. No photorealism, no text, no logos, no clutter.
```

**Alternative concepts:**
- *Literal metaphor:* a person drowning in a sea of meeting-room chairs, holding up a single email like a life raft.
- *Role reversal:* a bored conference-room table checking its watch while humans talk in circles around it.

**Notes:** Pairs well with the caption "Defending focus time since Wednesday." A New Yorker–style ink cartoon version would also suit a LinkedIn audience.
