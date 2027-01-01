# Features

## Text-to-Speech (Qwen3-TTS)

- **Preset speakers** — nine built-in voices: `Vivian`, `Serena`, `Uncle_Fu`, `Dylan`, `Eric`, `Ryan`,
  `Aiden`, `Ono_Anna`, `Sohee`.
- **11 languages** — `Auto`, Chinese, English, Japanese, Korean, German, French, Russian, Portuguese,
  Spanish, Italian. `Auto` lets the model infer language from the text.
- **Style instructions** — an optional free-text `instruct` field (e.g. `"Very happy."`) steers delivery
  style/emotion for preset-speaker synthesis.
- **Voice cloning** — upload (or record in-browser) ~3–10 seconds of reference audio plus its exact
  transcript to create a new custom voice. Cloned voices:
  - are validated against a strict id pattern and can't collide with preset speaker names,
  - are persisted to disk (`/voices`) and automatically restored on every service restart,
  - become immediately selectable in the speaker list alongside the presets,
  - can be deleted individually, which also removes their persisted files.
- **Toggleable cloning** — voice cloning (and the extra base model it requires) can be disabled entirely
  via `QWEN_TTS_ENABLE_CLONE=false` to save VRAM on deployments that only need preset speakers.

## Speech to text

The bot of the WhatsApp stack transcribes voice notes with the `lfm3-audio` service. The **Transcribe speech**
section of the web UI does not operate, because its two speech-to-text services were removed.

## Web UI (Nuxt 3)

The home page (`/`) has links to these pages:

| Page | Function |
|---|---|
| `/tts` | Text to speech and voice clone |
| `/share` | Send a queued message to multiple channels |
| `/connect` | Connect WhatsApp devices |
| `/logs` | Read the agent logs |
| `/models` and `/replay/<turn id>` | Model configurations and replays |

On `/tts` you can type text, select a preset or cloned voice and a language, add a style instruction and play the
audio. To clone a voice, record or upload reference audio and give its transcript. The page reads the voice list
from the TTS service when it loads.

The server of the web UI sends all calls to the other services. Thus, the browser does not get their addresses or
keys.

## Operational features

- **Health endpoints** (`GET /health`) on every backend service report model-load status, model id, and
  device, suitable for Docker healthchecks or external monitoring.
- **Model & voice persistence** across container restarts via the `models/` and `voices/` bind mounts.
- **GPU or CPU** — every backend service can run on an NVIDIA GPU (default) or be rebuilt for CPU-only
  inference via a Docker build arg.

## ai-extension

- **Get Recent Jobs**: watches a job list page, checks it each day, and announces new jobs by e-mail and in the Jobs
  chat. Refer to the [manual](./manual.md#57-get-recent-jobs).

A Chrome side-panel extension for chatting with an AI agent about the page you're browsing:

- **Use selection** — attaches the currently selected text on the page as context.
- **Use page** — attaches the whole page's visible text as context.
- **Save as Markdown** — saves a zip with the page's main content as a Markdown file and
  the images it references, in a folder that you select. Nothing is sent to the server.
- **Add to database** — paste Markdown about yourself; the server saves it as a file named after its
  content and lists it, with a short description, in the database's `index.md`.
- **Fill form** — the agent identifies the questions of the form on the page and looks the answers up
  through `index.md`. Each answer is shown in the chat and filled in only after you confirm it; missing
  answers are asked, filled and saved to the database. The form is never submitted.
- **Logged** — every exchange with the side panel, with its model and tool calls, appears on the web UI's
  `/logs` page under the agent `ai-extension`.
- **The same agent as WhatsApp** — chat uses the bot's model, skills, saved memory about you and specialists
  (coaches, critical-thinking analyst). The conversation continues across turns within one side panel session.
- **Read and search only** — from the browser the agent cannot send messages, use mail, schedule, run
  commands or save files or memory, and it cannot read the WhatsApp session folder. Ask on WhatsApp for those.
- **Create a post or an animation (with your confirmation)** — ask for "a post about X" or "an animated post about X".
  The `post-writer` agent writes the prompt and the panel shows it with **Confirm** and **Cancel** (and a "Publish as a
  draft article" box for image posts). Nothing runs until you press Confirm; a proposal expires after 15 minutes.
  The panel then shows the pipeline's steps and reports the result in the chat. Animations are never published.
  Needs the generate-posts service (`GENERATE_POSTS_URL`, `GENERATE_POSTS_API_TOKEN`), see `whatsap/docs/post-writer.md`.
- It can critically review attached text (`critique-text` skill) and search the web (Tavily).
- Chat replies render as Markdown (headings, lists, code, links). Images are not shown.

## WhatsApp bot (`whatsap`)

A WhatsApp bot (via `whatsapp-web.js`) that forwards `@ai`-prefixed chat messages to a LangChain
agent backed by Anthropic's Messages API (or the local `llama-server`, see `config.md`).

- **Multi-device** — link more than one WhatsApp account/phone to the bot at once, each with its
  own independent session, conversation memory, and scheduled tasks. Add a device via the terminal
  QR code or the [`ui` web UI's `/connect` page](#device-management-ui-connect).
- **Chat commands** (send any of these, prefixed with `@ai`, to a chat the linked account can see):
  - `@ai help` — list available commands.
  - `@ai <message>` — talk to the default agent.
  - `@ai @agent <agent name> [message]` — talk to a named agent instead (see below).
  - `@ai list agents` — list available named agents.
  - `@ai list channels` — list every chat the bot can see, by display name.
  - `@ai list groups` — list only the chats that are groups.
  - `@ai save <channel> members` — save a group's members (name, phone, admin) to `devices/<device>/channels/<channel-name>/members.md`.
  - `@ai clear session` — forget this chat's conversation with every agent.
  - `@ai schedule <describe task and timing>` — create a one-off or recurring scheduled task.
  - `@ai list tasks` / `@ai cancel task <name>` — manage scheduled tasks.
  - `@ai save the last graded story [as <name>]` — keep the story the story coach just graded.
  - `@ai save this story as <name>: <story>` — keep your own story without a review.
  - `@ai save the last graded pitch [as <name>]` / `@ai save this pitch as <name>: <pitch>` — the same for pitches.
  - `@ai mail <request>` — read Yahoo mail or prepare a draft (sent only after you answer `yes`).
  - `@ai list pitches` / `@ai read the pitch <name or number>` / `@ai delete pitch <name or number>` — manage this
    chat's saved pitches.
  - `@ai list stories` / `@ai read the story <name or number>` / `@ai delete story <name or number>` —
    manage this chat's saved stories.
  - `!ping` — health check, replies `pong`.
  - Any `@ai` message can include an attached or quoted image, or a voice note — the agent sees
    the image or hears the transcribed audio.
- **Auto-transcribed voice notes** — voice notes sent to allow-listed chats (`STT_ALLOWED_CHATS`)
  are transcribed (`lfm3-audio`) and forwarded to the default agent automatically, no `@ai` prefix needed.
- **Named agents** (`@ai @agent <name> ...`) — specialized personas with their own system prompt,
  tools, and skills:
  - `math-coach` — Socratic math tutor (guides toward the answer instead of stating it).
  - `story-coach` — storytelling coach for practicing/improving personal stories.
  - `story-builder` — writes a story from a theme or a description, has the `story-coach` review it (up to
    three reviews, stopping at a score of 8), revises it, and saves the final story to the chat's saved
    stories. Reach it with `@ai @agent story-builder <theme or description>`.
  - `enem-essay-coach` — argumentative-essay coach that scores essays with the official ENEM criteria
    (five competencies, six levels each, 0–1000, zero-score checks) and gives concrete feedback;
    can also propose practice themes. Reach it with `@ai @agent enem-essay-coach <essay or request>`.
  - `pitch-coach` — pitch practice for elevator pitches (networking, job interviews, sales) and business-idea
    pitches to investors, with scored feedback, retries, and tough Q&A drills. Reach it with
    `@ai @agent pitch-coach <your pitch or request>`.
  - `pitch-builder` — writes a pitch (elevator pitch or business-idea pitch) from a theme or description, has the
    `pitch-coach` review it (up to three reviews, stopping at a score of 8), revises it, and saves the final pitch in
    the chat's saved pitches (`@ai list pitches`). It never invents business facts: missing ones become
    marked placeholders. Reach it with `@ai @agent pitch-builder <theme or description>`.
  - `system-design-coach` — plays interviewer for system design practice and gives structured feedback. Its
    diagrams need `plantuml-renderer`, which no stack starts at this time.
  - `critical-thinking-analyst` — fact-checks claims, evaluates argument structure, flags
    logical fallacies and rhetorical strategies in a piece of text.
  - `task-scheduler` — creates/lists/cancels scheduled tasks (what `@ai schedule` delegates to).
  - `mail` — reads Yahoo mail and prepares drafts (`@ai mail`).
  - `post-writer` — makes posts with an image, or animated posts.
- **Skills** — a progressive-disclosure system (distinct from Claude Code's own skills) that
  injects a list of available skills into an agent's system prompt and lets it load a skill's
  full instructions on demand: `git-tasks`, `topic-research`, `effective-prompt-writing`,
  `vite-unit-tests`, `cron-scheduling`, `logical-fallacies`, `argumentation-strategies`,
  `argument-analysis`, `skill-creator` (for authoring new skills).
- **Scheduled tasks** — one-off or recurring (cron) tasks that run an agent later and deliver the
  result back to the originating WhatsApp chat.
- **Tools available to agents** — read/write/list files, execute bash, download a file, fetch a
  URL, web search (Tavily), render a PlantUML diagram, plus the scheduling tools above.
- **Replies go back to the right agent** — when you reply (WhatsApp quote-reply) to a message a
  specialized agent wrote — the daily story prompt from `story-coach`, an `@ai @agent …` answer, a
  `task-scheduler` question — your reply (text or voice note) is handled by that same agent, with the
  replied-to text as context, instead of the default agent. Replies to other messages go to the default
  agent, which is told to hand them to a matching specialist.
- **Audio on request** — ask the agent to turn text from the conversation into speech ("read that
summary to me", "make an audio of the story") and it sends a WhatsApp voice note to the same chat
via the `send_audio` tool. Audio is only generated when asked. Needs `TTS_URL` (see
`config.md`).
- **Saved stories** — after the story coach grades a story you told (at least 30 words, in one message or
  voice note), `@ai save the last graded story` keeps it with its score and feedback. Each chat sees only its
  own stories through these commands; the assistant's file tools are not restricted by this. Delete is
  immediate. The commands must be typed (not voice notes or the browser side panel).
- **Saved pitches** — the same for the pitch coach: after it grades a pitch you told (at least 20 words),
  `@ai save the last graded pitch` keeps it; pitches written by `pitch-builder` are saved automatically. Every
  version you save is its own entry in `@ai list pitches`.
- **Post writer** — `@ai @agent post-writer write a post about <topic>` (or a link/text, "with a funny
  image") creates the prompt, runs the `generate-posts` project's image pipeline and publishes a draft
  article. See `whatsap/docs/post-writer.md`.
- **Date and time awareness** — every agent call is stamped with today's date, time and timezone,
  and the `get_current_datetime` tool returns exact values (optionally for another timezone). Recurring
  task runs are told which day they are for. Configure the zone with `AGENT_TIMEZONE`.

### File storage

The file tools can keep files on local disk or in Amazon S3. Ask for a path that starts with `/s3/` to keep a file in
S3. Set it up with [`config.md`](./config.md#file-storage-local-and-s3).

### Progress notice

Sends `thinking...` before every model call in a live chat (`THINKING_MESSAGE`).

### Yahoo mail

Lists the latest inbox emails (read or unread), finds one by subject, reads it in pages and drafts replies that are sent
only after you answer `yes`. See `whatsap/docs/yahoo-mail.md`.

## Device management UI (`/connect`)

The `/connect` page of the Nuxt `ui` app (`http://localhost:3000/connect`, same app as the `/logs` viewer) for managing `whatsap`'s linked devices without
needing a terminal:

- **List devices** — name, label, and live connection status (`pending` / `connected` /
  `disconnected`).
- **Add a device** — name (lowercase letters/numbers/dashes) + a display label; creates a pending
  device request picked up by `whatsap`'s onboarding poller with no restart needed.
- **QR pairing page** — shows the device's live QR code (refreshable) until it's scanned, then
  flips to a "Connected" state automatically (polls status every 2 seconds). If the QR isn't
  scanned within about a minute, the device gives up and flips to "Disconnected" instead of
  sitting on a stale code indefinitely.
- **Reconnect button** — on a disconnected device, one click either reconnects silently (if its
  session is still valid) or shows a fresh QR code to re-scan.

## Send message to multiple channels (`/share`)

You ask the bot, in WhatsApp or in the side panel of the Chrome extension, to queue a message. A message has text,
a file, or the two. The maximum file size is 64 MB. You send the message from the `/share` page.

- **Only you send.** The agent can only put a message in the list.
- **Recipients** are chats and groups of the device that queued the message. WhatsApp Channels are not included.
- **Shared files** is a list of all queued files with their data. After a send, you can send a file again.
- **Results** show each recipient. You can send again to the recipients that failed.
- The list and a copy of each file are in Amazon S3. Without S3 settings, the function does not operate.

## Local model server (`llama-server`)

The speech stack has a small OpenAI/Ollama-compatible server (llama.cpp, Qwen3.5-4B GGUF). The web UI does not
use it. You can point the bot or `ai-extension/server` at it, but the WhatsApp stack uses a model server on the
host.

## Diagram rendering (`plantuml-renderer`)

A small internal HTTP service that renders PlantUML diagram source to SVG/PNG, used by the
`system-design-coach` named agent's `render_diagram` tool so it can produce architecture/sequence
diagrams as part of its feedback. Runs with a read-only filesystem, dropped capabilities, and no
shell invocation (see `plantuml-renderer/README.md`). No stack starts it at this time.


## Model configurations and log replay

- **Model configurations** (`/models`): a list of reasoning-model configurations — name, model name, base URL and API key — with Add, Edit and Delete. API keys are shown masked (last four characters); leaving the key blank on Edit keeps the stored one.
- **Reasoning Model** column in `/logs`: the real model that answered each turn (older rows show `—`), and a **Replay of #N** link on replayed turns that opens the original.
- **Replay** (`/replay/<turn id>`): pick a model configuration and re-run that turn's first user message with it, in a **sandbox**. The replay agent has mock tools only — mock chat, mock file system, mock mailbox — so it can never message anyone, send mail, write real files or run shell commands. The sandbox starts from what the original run saw (its logged file reads and mailbox reads) and the page shows the resulting chat messages, files (click one to read it), inbox, sent mail and the email viewer. The replay is logged as a normal turn linked to the original.

Limits: text only (logged images are placeholders), a fresh conversation, delegation works (the default agent can hand work to named agents, which run with their own prompt and allowed tools, the replay model and the same sandbox, and show up as sub-agent turns), but `execute_bash`, scheduled tasks and the post-writer pipeline (`post_run_pipeline`) are disabled. `web_search` and `fetch_url` stay real (read-only network).

## Conversation memory and compaction (`whatsap`)

Once a conversation reaches 10 messages (what you or the agent says; tool steps do not count), the agent saves what
matters from the oldest ones and removes them. This runs after your reply, so you do not wait for it; your next message
in that chat waits if it is still running. If saving fails, nothing is removed. Saved files, which survive restarts:

- `devices/<device>/memory/user-facts.md`: your name, preferences and who the people you mention are. Read by every
  agent, except in group chats and scheduled tasks. Agents also add to it as soon as you say a name.
- `devices/<device>/memory/conversations/<agent>-<chat>.md`: what happened in that conversation (capped at 8,000
  characters, oldest lines dropped).

The messages not yet compacted are still held in memory only, so a restart loses them.

To add a strategy, implement `CompactionStrategy` (`whatsap/lib/compaction/types.ts`), call `registerStrategy`
(`registry.ts`) and set `CONVERSATION_COMPACTION_STRATEGY` to its name. A strategy decides when to compact and what to
keep; saving and removing are done for it.
