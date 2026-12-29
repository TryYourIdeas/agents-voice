# Glossary (ubiquitous language)

Status: **UNVALIDATED** (derived from code and docs). Terms are written as the code uses them.

## Core terms

| Term | Meaning | Where it lives |
|---|---|---|
| **Device** | A linked WhatsApp account run by the bot (one `whatsapp-web.js` client, one `LocalAuth` session). Name matches `^[a-z0-9][a-z0-9-]{0,63}$`; it doubles as directory name and client id. Status `active` or `paused`. | `lib/devices.ts`, `devices/<name>/device.md` |
| **Device connection state** | Live state of a device: `pending` (QR shown), `connected`, `disconnected`. Not persisted. A QR left unscanned too long ends `disconnected`. | `lib/device-status.ts` |
| **Chat** | A WhatsApp conversation (1:1 or group, JID ending `@g.us`) on a device. Identified by `chatId`. | `bot.ts` |
| **Channel** | In this project's vocabulary, a chat as listed by `@ai list channels`; **not** a WhatsApp Channel (newsletter). Saved membership lives under `devices/<d>/channels/<name>/`. | `lib/channel-members.ts` |
| **Pending message** | A message (text, file or both) that an agent queued and that waits for the user to send or discard it. Not a `PendingDraft` (mail). | `whatsap/lib/outbox.ts`, `whatsap/tools/queue-message.tool.ts` |
| **Shared file** | The file of an outbound message, kept with its metadata and deliveries. After a send, the user can send it again. | `whatsap/lib/outbox.ts` (`OutboundFile`), `ui/pages/share.vue` |
| **Recipient** | A chat (group or user) that the user selects for a pending message. | `whatsap/lib/chat-list.ts` |
| **Delivery** | The send of a pending message to one recipient, with its result: not sent, sent or failed. | `whatsap/lib/outbox-delivery.ts` |
| **Job watch** | PLANNED (spec: 2026-12-29-recent-jobs-watch-design.md). A job list page that the system checks each day, with its parsing recipe and the job postings that it saw. | `ai-extension/server` |
| **Parsing recipe** | PLANNED (spec: 2026-12-29-recent-jobs-watch-design.md). The CSS selectors that find the jobs on one page. It is data, not code. | `ai-extension/server` |
| **Job posting** | PLANNED (spec: 2026-12-29-recent-jobs-watch-design.md). One job on a watched page: a title, the URL of its details and, if shown, publish date, salary range and job type. | `ai-extension/server` |
| **Job type** | PLANNED (spec: 2026-12-29-recent-jobs-watch-design.md). Where the work is done: `remote`, `on-site` or `mixed` (hybrid). Empty if the page does not say. | `ai-extension/server` |
| **Check** | PLANNED (spec: 2026-12-29-recent-jobs-watch-design.md). One reading of a watched page. The first check is the **baseline**: it announces nothing. | `ai-extension` |
| **Announcement** | PLANNED (spec: 2026-12-29-recent-jobs-watch-design.md). The e-mail and the chat message about new job postings. Code writes it, not an agent. | `whatsap` |
| **Jobs chat** | PLANNED (spec: 2026-12-29-recent-jobs-watch-design.md). The chat that gets the announcements: the group *Jobs* of the community *Automations*. | setting `JOBS_CHAT` |
| **`@ai` request** | A message starting `@ai`; the remainder is the command or free text. | `bot.ts` |
| **Voice note** | An audio message from an allow-listed chat; transcribed and sent to the default agent without `@ai`. | `bot.ts` |
| **Default agent** | The generalist agent. The only agent that can delegate. | `agent.ts` |
| **Named agent** (specialist) | An agent defined by `agents/<name>/agent.md`: system prompt, optional `allowed-tools`, `allowed-skills`, own skills. One instance per device per agent. | `named-agents.ts` |
| **Delegation** | The default agent handing a task to a named agent. Named agents cannot delegate, so no loops. | `middleware/agent-delegation-middleware.ts` |
| **Consult** | The one allowed agent-to-agent call: a builder (`story-builder`, `pitch-builder`) asks its coach to review a draft. The coach has no such tool. | `consult_story_coach`, `consult_pitch_coach` |
| **Builder / Coach** | A builder writes and revises; a coach scores and advises. At most 3 reviews; stop at score ≥ 8; keep the best version. | `agents/*-builder`, `agents/*-coach` |
| **Graded story** | A story the story coach has scored: told by the user, or written by the story-builder. A reply is a grade only with an overall score and a score table. | `lib/practice-rules.ts` |
| **Last graded story** | The most recent graded story of a chat; one per chat, replaced by the next. What `save the last graded story` keeps. | `lib/practice-store.ts` |
| **Saved story** | A story kept in the chat's story collection: a graded story, or the user's own text kept with `save this story` (not reviewed). Built stories are saved automatically (an unreviewed one too, marked not reviewed). | `devices/<d>/stories/<chat>/` |
| **Practice kind** | `story` or `pitch`: what a graded or saved piece is. A chat has one collection and one last graded piece per kind; the commands name the kind (`list stories`, `list pitches`). | `lib/practice-rules.ts` |
| **Piece** | A story or pitch in the Practice Library: graded, saved or last graded. | `lib/practice-store.ts` |
| **Graded pitch** / **Last graded pitch** / **Saved pitch** | As graded story, last graded story and saved story, for the pitch coach and the pitch-builder. A told pitch is at least 20 words (`ASSUMED`). Each saved pitch is its own entry: retelling and saving again adds another, it does not replace or join the earlier version. | `devices/<d>/pitches/<chat>/` |
| **Skill** | Progressive-disclosure instruction pack (`SKILL.md`) of the *agent* (not a Claude Code skill). Listed in the prompt, loaded on demand with `load_skill`. | `skills/`, `lib/langchain-agent-kit` |
| **Tool** | A function an agent can call. Some are **named-agent-only** (mail, post-queue, consult). | `tools/`, `namedOnlyTools` |
| **Thread** | The conversation state of one agent in one chat: `device:<d>:<chatId>` (default) or `device:<d>:agent:<name>:<chatId>`; scheduled runs use `device:<d>:scheduled:<task>:<ts>`. | `lib/devices.ts`, `lib/thread-chat.ts` |
| **Session** | A chat's conversation with every agent. `@ai clear session` resets it. | `bot.ts` |
| **Message owner** | The named agent that wrote a message the bot sent; a WhatsApp reply to it is routed back to that agent. Kept per device, last 500. | `lib/message-owners.ts` |
| **Scheduled task** | A file in `devices/<d>/tasks/` that runs an agent once or on a cron schedule and delivers the result to a destination chat. | `lib/tasks.ts`, `scheduler.ts` |
| **Archive (a task)** | Moving a finished/cancelled task to `tasks/archive/`; location, not a status flag, means "no longer active". | `lib/tasks.ts` |
| **Task memory** | Per-task continuity notes for recurring tasks, separate from general memory. | `lib/tasks.ts` |
| **Draft** (mail) | An e-mail or reply the mail agent *queued*; **not sent**. One per chat; expires after 15 min. | `lib/pending-mail.ts` |
| **Confirmation** | The human answering `yes`/`no` to a draft, matched by regex in code, never by the model. | `lib/pending-mail.ts` |
| **User facts** | Compacted facts about the user, read by every agent of the device; never shown in groups or scheduled runs. | `lib/compaction/memory-store.ts` |
| **Conversation notes** | Compacted notes of one agent in one chat. | same |
| **Compaction** | After a reply, the oldest N messages of a thread are saved as notes/facts then removed. Strategy decides *when/what*; the runner saves first, removes second. | `lib/compaction/` |
| **Leaked tool call** | A tool call the model wrote as text in its reply, so no tool ran. Never sent to a chat. | `middleware/leaked-tool-call-middleware.ts`, `util.ts` |
| **Turn** | One user message → final reply of one agent; sub-agent turns link by `parent_turn_id`. Source: `chat` \| `scheduled` \| `delegated`. | agent log |
| **Event** | A model response or a tool call/result inside a turn. | agent log |
| **Model configuration** | A named `(model, baseUrl, apiKey)` managed in the UI, used for replay. | `lib/model-configs.ts` |
| **Replay** | Re-running a logged turn with a different model in a **sandbox** of mock tools; nothing real can happen. | `lib/replay/` |
| **Sandbox** | In-memory mock world of one replay: files, mailbox, chat. | `lib/replay/sandbox.ts` |
| **Post proposal** | A post (or animation) the `post-writer` agent *proposed* from the side panel: name, raw prompt, kind, publish flag. It runs nothing; the user sees the full prompt and starts it with **Confirm**. One per panel conversation; expires after 15 min. | `lib/pending-post.ts` |
| **Post run** | The generate-posts pipeline run a confirmed proposal started, with its progress and result, polled by the panel. | `lib/post-runs.ts` |
| **Browser profile** | The restricted agent profile behind the Chrome side panel: tool subset, read-only memory, no WhatsApp notices. | `browser-agent.ts` |
| **Knowledge (extension)** | The text database used to fill web forms. Owned by the extension server, not the agent. | `ai-extension/server/knowledge.ts` |
| **Field draft** | A proposed answer for one form field that the user selected in the side panel. Instructions change it. The page changes only on **Fill in**. | `ai-extension` |
| **Storage** | The one interface that saves and reads files on local disk or in Amazon S3. | `lib/storage` |
| **Mount** | A top-level name in a storage path, `/local` or `/s3`, that selects where the file is. | `lib/storage` |
| **Storage path** | A mount and a path below it, for example `/s3/reports/a.md`. A relative path means `/local`. | `lib/storage` |
| **Storage scope** | A view of storage limited to one prefix in each mount, for example one device. | `lib/storage` |
| **Run lock** | The file that lets only one runner process a generate-posts prompt queue at a time. `PLANNED (spec: 2026-12-22-file-storage-design.md)` | `generate-posts` |

## generate-posts terms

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
| **Generation** | The production of one item (article, social post, tip, image, video, animation) on request, outside a full pipeline. | `generate-posts/generation/` |
| **Generation job** | One requested generation, with its state, progress and files. Not a *post run*, which is a full pipeline run. | `generate-posts/mcp/` |

## Terms that are easy to confuse

| Don't conflate | Distinction |
|---|---|
| *Channel* vs WhatsApp *Channel (newsletter)* | Here a "channel" is just a chat. Newsletters are not modelled. |
| *Session* vs *thread* vs WhatsApp *session* | WhatsApp session = `LocalAuth` credentials of a device (sensitive). Thread = one agent's conversation. Session (user term) = all threads of a chat. |
| *Memory* (agent file memory, `memory/index.md`) vs *task memory* vs *compaction memory* | Agent-written notes; per-task continuity; automatic facts/notes saved by the runner. |
| *Skill* (agent) vs *skill* (generate-posts) vs Claude Code skill | Same file shape, unrelated systems. In generate-posts, the pipeline finds a skill by role or category. |
| *Proposal* vs *draft* | A post proposal is a prompt awaiting the user's Confirm; a (mail) draft is an e-mail awaiting a `yes`. The pipeline's own *draft article* is the unpublished result on the site. Three different things. |
| *Field draft* vs *draft* (mail) | A field draft is text for a web form, written on **Fill in**. It is never sent. |
| *Job posting* vs *generation job* | PLANNED (spec: 2026-12-29-recent-jobs-watch-design.md). A job posting is a job offer on a web page. A generation job is work that `generate-posts` does. |
| *Draft* vs *sent* | An agent can only produce a draft. Sending is a separate human-authorised act. |
| *Cancel* a task vs *complete* a task | Both archive the file; the archive records the reason. |
| *Post* vs *Tip* vs *Social post* | Article for the site; short practical item with only a title; teaser (≤ 500 words) that links to the post. |
| *Raw prompt* vs *improved prompt* vs *image prompt* vs *video prompt* | Human topic; writer's brief; text-to-image input; text-to-video input. Four different artifacts, one name each. |
| *Post video* vs *animation* | `post-with-video.js` asks Alibaba's video model for one ≤ 10 s clip; `post-with-animation.js` draws SVG scenes with a generated voice. |
