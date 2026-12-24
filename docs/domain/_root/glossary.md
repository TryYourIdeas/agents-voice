# Glossary (ubiquitous language)

Status: **UNVALIDATED** (derived from code and docs). For whatsap-agent terms see
`whatsap-agent/docs/domain/glossary.md`; the ones needed to avoid confusion are repeated at the end.

## generate-posts

| Term | Meaning | Where it lives |
|---|---|---|
| **Raw prompt** | The rough topic a person drops into a queue as a `.txt`/`.md` file. The only human input. | `prompts-*/pending/` |
| **Improved prompt** (brief) | The raw prompt rewritten, with ambiguity resolved by explicit assumptions, ready to write from. Produced by the `prompt-improver` skill. | `post-common.js: improvePrompt` |
| **Post** | An article for tryyourideas.com written from the improved prompt, then humanized. Has `post.md`. | `writePost` |
| **Tip** | A short, practical item (not an article) published through the Tips API. Has `tip.md`, only a `title` (no slug/description). | `tips-with-image.js` |
| **Humanize** | Rewrite of a draft so it reads as written by a person (`humanizer` skill, *embedded mode*: output only the text). | `humanizePost` |
| **Metadata** | `{ title, description, slug }` of a post (title ≤ 100 chars, description ≤ 200 chars, built from the finished post only). | `buildArticleMetadata` |
| **Slug** | `slug(title)` (≤ 80 chars, ASCII) + `-<timestamp>`; unique per run. Also forms the post's public URL. | `buildUniqueSlug` |
| **Social post** | Condensed teaser of a post, ≤ 500 words, ending `See full post in <site>/news/<slug>`. Saved as `post-for-social-networks.md`. | `buildSocialPost` |
| **Skill** | A `SKILL.md` with `name`, `role` and optional `category`; the pipeline finds it by role (`findSkillByRole`) or category (`findSkillsByCategory`). | `skills/`, `skills.js` |
| **Role** | The job a skill does in a pipeline: `prompt-improver`, `humanizer`, `image-prompt`, `image-prompt-funny`, `video-prompt`, `video-script`, `video-storyboard`. | skill front-matter |
| **Category `image-prompt`** | Set of skills that can turn a post into an image prompt (`post-illustration-prompt`, `funny-post-image-prompt`). | skill front-matter |
| **Image prompt** | Text-to-image prompt written from the finished post by an image-prompt skill. Saved as `image-prompt.txt` / `image-prompt-funny.txt`. | `buildIllustrationPrompt` |
| **Illustration** | A generated 1:1 image, compressed to ≤ 900 KB. | `image.js` |
| **Featured image** | The one illustration published with the article; chosen by the chat model when several exist. | `selectFeaturedImage` |
| **Draft** | The only status the pipeline publishes: an article/tip a human must still release. | `publishArticle`, `publishTip` |
| **Pending / In-progress / Done** | The three states of a queued prompt file, as three directories. | `prompts-*/` |
| **Output directory** | `prompts-*/output/<prompt name>/`: everything produced for one raw prompt. | — |
| **Beat** | One narrative unit of an animated video: `id`, narrative `role`, `narration`, visual intent. | `video-script.json` |
| **Narrative role** | `hook, setup, question, explanation, turn, reveal, payoff` (provisional); their order is validated. | `config/video/narrative.json` |
| **Narration** | Voice-over of one beat, synthesized to a WAV whose measured length sets the scene's duration. | `narration/*.wav` |
| **Storyboard** | Per beat: scene type and content, characters and actions, one camera move, a transition, cues (fractions 0–1). | `storyboard.json` |
| **Scene type / Camera move / Cue** | Catalogue entries a storyboard may use; unknown ones are rejected. | `config/video/`, `assets/characters/` |
| **Character** | A reusable drawn character (robot, person, attacker) used by scenes. | `assets/characters/` |
| **Render-only** | Rebuild the video from the saved script, narration and storyboard with no API call. | `--render-only` |

## Terms that are easy to confuse

| Don't conflate | Distinction |
|---|---|
| *Post* vs *Tip* vs *Social post* | Article for the site; short practical item with only a title; teaser (≤ 500 words) that links to the post. |
| *Raw prompt* vs *improved prompt* vs *image prompt* vs *video prompt* | Human topic; writer's brief; text-to-image input; text-to-video input. Four different artifacts, one name each. |
| *Draft* (generate-posts) vs *draft* (whatsap-agent mail) | Unpublished article/tip awaiting release on the site vs an e-mail queued awaiting a human `yes`. Same word, unrelated contexts. |
| *Skill* (generate-posts) vs *skill* (whatsap-agent) vs Claude Code skill | Role/category-addressed instruction file vs agent progressive-disclosure pack vs Claude Code's own. |
| *Post video* vs *animation* | `post-with-video.js` asks Alibaba's video model for one ≤ 10 s clip; `post-with-animation.js` draws SVG scenes with a generated voice. |
| *Thread* / *Session* | whatsap-agent only; not used in generate-posts. |
