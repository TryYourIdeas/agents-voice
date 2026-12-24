# Glossary (ubiquitous language)

Status: **UNVALIDATED** (derived from code and docs). Terms are written as the code uses them.

## Core terms

| Term | Meaning | Where it lives |
|---|---|---|
| **Device** | A linked WhatsApp account run by the bot (one `whatsapp-web.js` client, one `LocalAuth` session). Name matches `^[a-z0-9][a-z0-9-]{0,63}$`; it doubles as directory name and client id. Status `active` or `paused`. | `lib/devices.ts`, `devices/<name>/device.md` |
| **Device connection state** | Live state of a device: `pending` (QR shown), `connected`, `disconnected`. Not persisted. A QR left unscanned too long ends `disconnected`. | `lib/device-status.ts` |
| **Chat** | A WhatsApp conversation (1:1 or group, JID ending `@g.us`) on a device. Identified by `chatId`. | `bot.ts` |
| **Channel** | In this project's vocabulary, a chat as listed by `@ai list channels`; **not** a WhatsApp Channel (newsletter). Saved membership lives under `devices/<d>/channels/<name>/`. | `lib/channel-members.ts` |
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

## Terms that are easy to confuse

| Don't conflate | Distinction |
|---|---|
| *Channel* vs WhatsApp *Channel (newsletter)* | Here a "channel" is just a chat. Newsletters are not modelled. |
| *Session* vs *thread* vs WhatsApp *session* | WhatsApp session = `LocalAuth` credentials of a device (sensitive). Thread = one agent's conversation. Session (user term) = all threads of a chat. |
| *Memory* (agent file memory, `memory/index.md`) vs *task memory* vs *compaction memory* | Agent-written notes; per-task continuity; automatic facts/notes saved by the runner. |
| *Skill* (agent) vs Claude Code skill | Same file shape, unrelated systems. |
| *Proposal* vs *draft* | A post proposal is a prompt awaiting the user's Confirm; a (mail) draft is an e-mail awaiting a `yes`. The pipeline's own *draft article* is the unpublished result on the site. Three different things. |
| *Field draft* vs *draft* (mail) | A field draft is text for a web form, written on **Fill in**. It is never sent. |
| *Draft* vs *sent* | An agent can only produce a draft. Sending is a separate human-authorised act. |
| *Cancel* a task vs *complete* a task | Both archive the file; the archive records the reason. |
