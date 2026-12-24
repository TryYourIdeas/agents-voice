# Open questions and model/code alignment

Status: **UNVALIDATED**. Nothing here has been confirmed with the product owner. whatsap-agent's own questions are in
`whatsap-agent/docs/domain/open-questions.md`.

## A. Questions for the domain owner (generate-posts)

1. A job that fails halfway stays `in-progress` and is retried first next run (assumed). Should it be retried
   automatically, parked as `failed`, or alerted? Today a poison prompt could block the queue.
2. Should a **Tip** also get a social post, like a Post (assumed: no)?
3. Why does the post writer allow 15 tool iterations in `post-with-image.js` / `tips-with-image.js` but 5 in
   `post-common.js` (used by video and animation)? Is the difference intended?
4. Is the 500-word social limit the same for all networks (X, LinkedIn, Facebook), or does each need its own length?
5. When both image skills are selected, is the "featured" choice made by the model acceptable, or should an editor choose?
6. Should the pipeline ever publish as anything other than `draft`? (Assumed never.)
7. Are the animation's narrative roles and camera rules final once reference calibration is done, or will the order change?
8. Is the generated-image size (1664×928 vs "1:1 illustration") the same in the pipelines as in `generate-image.js`? The README says 1:1 for pipelines, 1664×928 for the one-off script (`ASSUMED` both true).

9. ~~Should the Chrome side panel be able to start a post or animation?~~ **Resolved 2026-12-21:** yes, human-gated. The
   `post-writer` agent only proposes; the user's Confirm in the panel starts the run (spec
   `whatsap-agent/docs/superpowers/specs/2026-12-21-browser-post-proposal-design.md`).

## B. Where the code does not yet express the model

| Concept | Signal (file) | What it might mean | Value |
|---|---|---|---|
| **Shared post steps** | `post-with-image.js`, `tips-with-image.js`, `post-common.js` duplicate fetch/chat/retry code | One `content-production` module imported by all pipelines | High — a fix is made once (backlog item) |
| **`Slug` / `WordLimit` value objects** | `slugify`, `buildUniqueSlug`, `limitWords` are loose functions repeated per file | Pure, unit-tested value objects | Medium |
| **`QueuedPrompt` state** | Directory moves repeated in each `processPromptFile` | One queue module with `claim/complete` and a failure state | Medium |
| **Storyboard validation** | Rules listed in the animation spec | Pure `validateStoryboard(script, catalogue)` policy — verify it is separate from rendering | Medium |
| **Post step may write a video brief instead of an article** | `docs/backlog.md` | The writer needs the invariant "`post.md` is always an article", even when the prompt mentions a video | High — a stated business rule not yet enforced |
| **Events** | None exist; state changes are log lines | Not needed; do not add speculatively | Low |

## C. Not modelled on purpose

One-off scripts (`generate-image.js`, `generate-video.js`, `s3-upload.ts`, `list-models.ts`, `test-anthropic.ts`),
provider wire formats (DashScope), and for whatsap-agent the voice services, `llama-server` and the Nitro proxy routes.
