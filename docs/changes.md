# Changes

## 2026-12-25 — Chat names on `/share`

- Chat names showed as a column of letters after a visit to `/tts`. The styles of `/tts` now apply only to that page.

## 2026-12-25 — Share files that the post pipeline made

- `queue_message` now accepts an output link of `generate-posts`. Before, the bot could not read these files.

## 2026-12-25 — Send message to multiple channels

- The bot has a new tool, `queue_message`. It puts a text or a file in a list in Amazon S3.
- The new page `/share` of the web UI sends a queued message to the chats and groups that you select.
- Set `OUTBOX_UI_TOKEN` in `.env`.
- Compose now publishes the web UI only on `127.0.0.1`, in the two stacks (`UI_BIND_ADDRESS`).

## 2026-12-25 — `ai-extension`: select the folder for saved pages

- **Save as Markdown** now writes the zip to a folder that you select, not to the download folder of Chrome.
- The new **Change folder** button selects a different folder.
- A file with the same name is not replaced. The extension adds a number to the new file name.
- The version of the extension is now 1.1.0.
- `npm run build` of the extension now increases the version on `main`, on a release branch. Refer to
  `ai-extension/CLAUDE.md`.

## 2026-12-24 — MCP server for single generations

- New service `generation-mcp` (`127.0.0.1:3120`) with one MCP tool for each generation. Refer to
  [the guide](../generate-posts/docs/user-guides/mcp.md). It needs `GENERATION_MCP_TOKEN` in `.env`.
- The `post-writer` agent of the bot uses these tools for single items. `post_generate` still makes full posts.
- The generation code is now one module for each step in `generate-posts/generation/`.

## 2026-12-24 — `agent-eco` is the repository root

- The repository moved one folder up. The `whatsap-agent/` folder does not exist any more.
- The domain documents of the old parent folder are now part of `docs/domain/`.

## 2026-12-24 — `generate-posts` merged into this repository

- The `generate-posts` project is now the `generate-posts/` folder, with its history. Before, it was a separate
  repository in the adjacent folder.
- The Compose file builds and mounts `./generate-posts`.

## 2026-12-24 — File tools renamed, leaked tool calls stopped

- The file tools are now `read_file` and `write_file`. The model used these names, which were not declared, so its
  calls stayed in the reply as text. Replay still reads the old names in logged turns.
- A turn that ends on a tool call written as text now fails instead of being sent to the chat.
- The scheduler runs tasks only on a connected device and waits 10 minutes after a failed run.

## 2026-12-22 — Documentation brought up to date

- Rewrote the user manual and the root `README.md`.
- Removed references to compose files and speech-to-text services that do not exist.
- Updated the configuration, features, API, `whatsap/` documents and `docs/index.md` to agree with the code.
- No code changed.

## 2026-12-21 — Unused compose stacks and STT services removed

- Deleted `whatsap-qwen3.6-stt-tts-vision-compose.yml`, `whatsap-lfm3-stt-tts-vision-kokoro-docker-compose.yml`,
  `whatsap-llama-cpp-stt-tts-vision-plantuml.yml` (it differed only by wiring `plantuml-renderer`, still in the repo),
  `start-qwen3.6.sh`, `whisper-speech-to-text/` and `qwen-speech-to-text/`.
- `docker-compose.yml`: removed the `stt` and `qwen-stt` services and the UI's STT URLs and dependency.
- The active stack is `whatsap-llama-cpp-stt-tts-vision.yml`; `stop.sh` and the docs now name it.
- Known gap: the UI's `/api/stt` proxy and the transcribe form on `/tts` still target the removed backends.

## 2026-12-21 — In-repo llama.cpp builds removed

- Deleted `llama/`, `llama.cpp/` and `llama-gpu/` (about 2 GB, gitignored, unused by `whatsap-llama-cpp-stt-tts-vision.yml`).
  Kept: `llama-server/Dockerfile*`, `scripts/build-llama-gpu.sh`, `start-llama-server*.sh`, `model-qwen3.5/` and the README
  build steps, so the small Qwen3.5-4B local server can be rebuilt later. The `docker-compose.yml` `llama-server` service
  and the `*-gpu` Dockerfiles need those directories recreated first.

## 2026-12-15 — Domain model documented in `docs/domain/`

- New `docs/domain/` (README, glossary, context map, aggregates/invariants, open questions) written with the DDD
  skills: subdomains classified core/supporting/generic, five core contexts modelled, and the places where the code
  does not yet express the model listed as candidates for a later refactoring. Marked UNVALIDATED (derived from code
  and docs). Documentation only; no code changed.

## 2026-12-15 — New `pitch-builder` agent

- `whatsap/agents/pitch-builder/`: writes a pitch from a theme or description, sends each draft to the `pitch-coach`
  (new named-agent-only tool `consult_pitch_coach`, review mode: no practice session, no progress-file changes),
  revises, and saves the final pitch as `pitches/<title>-<date>.md` in the device folder (never overwriting). At most
  three reviews; stops once the coach scores 8 or more. Facts about the business are never invented: gaps are marked
  placeholders listed in the answer.
- The two consult tools share one implementation; `consult_story_coach`'s text parameter is now called `text`.
- In replays the coach runs too (replay model, sandbox tools).
- Reach it with `@ai @agent pitch-builder <theme>`. Rebuild/restart `whatsap`.

## 2026-12-15 — New `story-builder` agent

- `whatsap/agents/story-builder/`: writes a story from a theme or description, sends each draft to the `story-coach`
  (new named-agent-only tool `consult_story_coach`, review mode: no practice session, no progress-file changes),
  revises, and saves the final story as `stories/<title>-<date>.md` in the device folder (never overwriting).
  At most three reviews; stops once the coach scores 8 or more.
- Reach it with `@ai @agent story-builder <theme>` or by asking the default agent to write a story.
- In replays the coach runs too, with the replay model and the sandbox's tools (like delegation), so the whole process
  can be evaluated with another model. Only tools that change something are mocked.
- Rebuild/restart `whatsap`.

## 2026-12-14 — The side panel chats with the WhatsApp agent

- Chat is answered by the bot's agent: same model, skills, memory and specialists. From the browser it can only
  read and search.
- The extension server no longer has an agent, shell or the `logs/` folder, and port 4100 is published on this
  computer only. The bot must be running.
- Side panel replies no longer show images.
- Rebuild `whatsap` and `ai-extension-server`, and the extension.

## 2026-12-14 — ai-extension exchanges appear in the agent logs

- Chat messages, Fill form, form answers and Add to database are recorded in `logs/agent-logs.db` and shown
  on `/logs` with agent `ai-extension`, including model and tool calls.
- The log writer moved to `lib/langchain-agent-kit`, used by both agents.
- Rebuild `whatsap` and `ai-extension-server` (both), and the extension.

## 2026-12-14 — ai-extension: fill forms from a text database

- New **Fill form** and **Add to database** buttons. The agent identifies the form on the page, proposes
  answers from your Markdown notes, fills each only after you confirm, and saves answers you type.
- Fixed: streamed model replies were joined with line breaks between chunks, which broke JSON replies
  from the local model (the chat used the same code).
- Rebuild `ai-extension-server` and the extension to pick it up.

## 2026-12-14 — Conversation compaction and persistent conversation memory

- At 10 messages the oldest ones are turned into saved facts and notes and removed, after the reply. Facts about the
  user and the people they mention, and per-conversation notes, survive restarts. Strategies are pluggable. See
  `docs/user-guides/features.md` and `config.md`. Restart/rebuild the `whatsap` container to pick it up.

## 2026-12-14 — Specialist agents' answers reach the chat unchanged

- The default agent reworded a specialist's answer before sending it and dropped parts of it: the pitch-coach's ten
  score dimensions arrived as 6, then 5, then 4. When a delegation needs no further work, the specialist's answer is
  now the reply, with no second model call. The default agent can still continue with it (`needsMoreWork`), and still
  handles failed delegations. It is also told not to add its own scoring criteria to the delegated task. Restart/rebuild
  the `whatsap` container to pick it up.

## 2026-12-12 — New `pitch-coach` agent

- `whatsap/agents/pitch-coach/`: a coach for pitching, modelled on `story-coach`. It covers general elevator pitches
  (networking, job interviews, sales, formal meetings, virtual) and business-idea pitches to investors, partners or
  customers. It scores a pitch on ten dimensions (hook, clarity, problem, solution, value proposition, audience fit,
  credibility, call to action/ask, conciseness, delivery), checks the spoken length against the time limit, gives
  fixes with a named technique and an example, and moves up five levels from a 30-second pitch to tough investor Q&A.
  It never invents facts about the user's business. Progress is kept in `pitch-coach-progress.md`. Seven skills carry
  the techniques, based on the Asana elevator-pitch guide plus Kawasaki, Sequoia, YC and Paul Graham material. Reach it
  with `@ai @agent pitch-coach …`; rebuild/restart the `whatsap` container to pick it up.

## 2026-12-12 — Agent replies include text written next to a tool call

- The bot sent only the agent's last message. When a model wrote its answer in the same step as a tool call (the
  story-coach's evaluation, together with the call that saves `story-coach-progress.md`) and then added a short closing
  line, only the closing line reached WhatsApp. It now sends everything the agent said since the user's last message,
  in order, skipping steps without text. Applies to the default agent, named agents and replays. Restart/rebuild the
  `whatsap` container to pick it up.

## 2026-12-10 — `ai-extension`: side panel buttons look like buttons

- Outlined **Use selection**, **Use page**, **Save as Markdown** and remove-context buttons, a solid blue **Send**, with
  hover, keyboard-focus and disabled states. The message box matches and has a placeholder. Send is greyed out while a
  message is being sent.

## 2026-12-10 — `ai-extension`: save the current page as Markdown

- New **Save as Markdown** button in the side panel: downloads a zip with the page's main content as Markdown plus the
  images it references. Runs entirely in the extension. Rebuild it (`npm install && npm run build`) and reload it in
  `chrome://extensions`.

## 2026-12-10 — `start.sh` serves the model with llama.cpp instead of LM Studio

- `start.sh` runs `/mnt/data/llms/start-server.sh` in the background before starting the Qwen4 stack.
- `start.sh` waits until the server has loaded the model; server output goes to `logs/llama-server.log`.
- `stop.sh` stops that `llama-server` (matched by port) instead of running `lms server stop`.

## 2026-12-10 — "thinking..." notice on every LLM call

- While answering in a chat, the default agent and named agents send `thinking...` before each model call, so the
  user can see work is still going on. Scheduled runs and replays send nothing. `THINKING_MESSAGE` changes the text;
  empty turns it off.

## 2026-12-10 — Scheduled tasks use the device's current WhatsApp client

- After a failed first `initialize()` and its automatic retry, every scheduled task failed with
  `Attempted to use detached Frame`: the scheduler still held the destroyed client. It now looks up the registered
  client on each poll.

## 2026-12-09 — `lfm3-audio` uses the host's llama.cpp build

- The image no longer clones and compiles llama.cpp. It copies `llama-mtmd-cli` and `llama-tts` from `LLAMA_BIN_DIR`
  (default `/mnt/data/llms/llama.cpp/build/bin`) and runs on `debian:trixie-slim` with the CUDA 13 libraries.

## 2026-12-08 — Mail agent lists subjects first and opens one email at a time

- Asking for one email by subject failed with a context overflow: the only tool returned up to 25 unread emails with
  bodies (about 40,000 tokens against a 16,384-token context). `yahoo_get_new_emails` is replaced by
  `yahoo_list_emails` (latest inbox mail, read or unread, no bodies, optional subject filter) and `yahoo_read_email`
  (one email, in 4000-character pages). Marking as read is now per opened email.

## 2026-12-08 — Scheduled tasks find chats by contact name or username too

- Both scheduled tasks failed with `destination chat '@jlabrada71' not found`: WhatsApp Web titles that chat with the
  phone number, and `@jlabrada71` is only on its contact record. The scheduler now matches the chat title first, then
  the contact's saved name or username.

## 2026-12-08 — Qwen compose stacks named after the model they run; Qwen4 35B variant

- `whatsap-qwen3.8-stt-tts-vision-compose.yml` renamed to `whatsap-qwen3.6-stt-tts-vision-compose.yml` (it runs
  `qwen/qwen3.6-35b-a3b`); its Compose project is now `agents-voice-whatsap-qwen36-stt-kokoro-vision`.
  `start.sh` and `stop.sh` now use the Qwen4 file below.
- New `whatsap-qwen4-35b-stt-tts-vision-compose.yml`: the same stack with `qwen/qwen4-35b-a3b` for reasoning and vision.

## 2026-11-19 — Tool-call budget per request; `find` tolerates model-number spellings

- Agent log turns 13 and 16 ended in "stuck looping" after ~30 tool calls with no answer; the prompt's "stop after
  ~6 searches" was ignored. New `middleware/tool-budget-middleware.ts` (default and named agents): once a request
  has used its tool-call budget (40% of `AGENT_RECURSION_LIMIT`, i.e. 24 at 60; scheduled tasks 40% of their
  larger limit; override with `TOOL_CALL_BUDGET` / `SCHEDULED_TOOL_CALL_BUDGET`) further tool calls are
  disabled and the model must answer with what it found and say what is missing.
- `fetch_url` `find` matches "NM40" in "NM 40/12", "NM-40", etc.
## 2026-11-19 — Token totals in the `/logs` viewer

- Summary cards for total tokens in/out and a "Tokens by agent" table; a "Tokens in / out" column per turn
  (includes its sub-agent turns); the turn detail header shows the turn's tokens and, when it delegated,
  the total with sub-agents. `/api/logs/stats` `totals` gained `input_tokens`/`output_tokens`; turn rows
  and `/api/logs/turns/:id` gained token fields. Turns with no recorded usage show "—".

## 2026-11-19 — A failing tool no longer aborts the whole request

- Agent log turn 15: `execute_bash` failed (`file: not found`) and the thrown error ended the request with
  "Sorry, something went wrong". New `middleware/tool-error-middleware.ts` (default and named agents) turns
  any thrown tool error into an error result the model can read and work around. (The turn's error was
  labelled `FetchUrlGuardMiddlewareError` only because that middleware wrapped the failing call.)
- `my_read_file` returns PDFs as extracted text instead of raw bytes.

## 2026-11-19 — `fetch_url`: body timeouts no longer abort the turn; `find` searches long documents

- Agent log turn 14: the 30 s timeout fired while a page body was still downloading and, thrown outside the
  initial `fetch()`, aborted the turn. All `fetch_url` errors are now returned as text.
- New `find` parameter (terms separated by `|`): returns only the sections around the matches, so the
  agent can look up "NM40" in a 740 000-character PDF catalogue in one call instead of paging 15 times.

## 2026-11-19 — `fetch_url` reads PDFs and pages long documents; bounded research

- Agent log turn 13 hit the recursion limit: `fetch_url` returned the raw bytes of a PDF catalogue
  (`%PDF-1.7 …`), the agent downloaded it and looked for a converter that was not in the container.
  `fetch_url` now converts PDFs to text with `pdftotext` (`poppler-utils` added to `whatsap/Dockerfile`;
  **rebuild the image**), and takes an `offset` to read long pages/PDFs in parts.
- System prompt: research is bounded (about 6 searches/fetches, then answer with what was found).

## 2026-11-19 — `fetch_url` returns errors instead of aborting the turn

- A DNS failure (`EAI_AGAIN`, e.g. a URL the model guessed) or an HTTP 403 made `fetch_url` throw, which
  aborted the whole request with "Sorry, something went wrong" (seen in the agent logs, turns 5, 11, 12).
  The tool now returns the error as text so the agent can try another source.
- New "Web sources" rule in the system prompt (only fetch URLs the user gave or that appeared in search
  results/fetched pages) and a code-level guard, `middleware/fetch-url-guard-middleware.ts` (default and
  named agents): `fetch_url` for a URL not seen in a user message or tool result is blocked with an error
  the model can read. `FETCH_URL_GUARD=false` disables it.

## 2026-11-19 — Agent logs: truncated `data` JSON no longer breaks `/api/logs/stats`

- The logger cut oversized event `data` (e.g. a big `my_write_file` argument) mid-JSON, so the token
  queries failed with `malformed JSON` (HTTP 500). `data` is now always valid JSON (long strings are
  shortened, `usage` is kept) and the viewer ignores already-stored invalid rows.

## 2026-11-18 — `post-writer` agent (generate-posts integration)

- New named agent `post-writer` with skill `post-prompt-writing` and named-only tools `post_queue_prompt` /
  `post_run_pipeline` (`lib/generate-posts.ts`): writes the prompt, runs `web/generate-posts`'
  `post-with-image.js` and publishes a draft article automatically. Refuses to run while other prompts are
  queued in generate-posts. All `whatsap-*-docker-compose.yml` mount `../generate-posts`.

## 2026-11-17 — `ui` home page; TTS/STT moved to `/tts`

- `/` is now a landing page linking to the three tools: `/tts` (the TTS/STT screen, moved from `/`),
  `/connect` (device connect UI) and `/logs` (agent log viewer). Bookmarks to `http://localhost:3000`
  for the TTS screen need to become `http://localhost:3000/tts`. The `/api/*` routes are unchanged.

## 2026-11-17 — Device connect UI merged into the `ui` app (`/connect`), alongside `/logs`

- The standalone `whatsap/devices-ui` app is gone. Its pages and API routes now live in `ui/`: `/connect`
  (device list, Add Device, QR pairing, Reconnect) and `/api/devices*`, `/api/new-device`, next to the
  agent log viewer at `/logs`. Device names are now validated on the proxied routes and the new-device
  label is forced onto one line.
- The `whatsap-*-compose.yml` files run one `ui` service on port 3000 (was `devices-ui` on 3003);
  `start.sh` starts `whatsap` and `ui`. The `whatsap-devices-ui` image is no longer used.

## 2026-10-31 — Date awareness and the AI-news search loop

- `whatsap`: the daily "AI news" scheduled task looped on `web_search` until the recursion limit
  (Oct 30 and 31) and produced nothing after 2026-09-24. Cause: the agent had no clock, and its
  task-memory note was a dated narrative of the Sep 24 run, so it kept re-verifying those stories.
- New `get_current_datetime` tool and `datetimeMiddleware` (stamps every model call with today's date,
  time and timezone); timezone from `AGENT_TIMEZONE` (then `TZ`, then the system zone).
- Recurring-task prompts now state today's date and tell the agent notes are not today's facts.
- `web_search` answers an identical repeated query (same thread) with a nudge instead of searching again.
- The scheduler no longer counts a recursion-limit run as successful: it retries once after 10 min, then
  tells the chat and waits for the next schedule.
- Follow-up from the Nov 1 run (date fix worked, but it still hit the limit): attempt 1 saved everything
  then kept re-verifying; the blind retries re-read and re-fetched dead URLs. Retries now carry a resume
  note, the prompt says to skip failed (403/404) pages and stop once files are saved, "new since
  <timestamp>" became "published in the last 24 hours", scheduled runs get `SCHEDULED_RECURSION_LIMIT`
  (default 2x chat limit), and the lfm3 compose files set `AGENT_TIMEZONE`.

## 2026-10-30 — Path consistency and reply routing

- `whatsap`: `execute_bash` now runs in the device folder (same root as the file tools), the file
  tools accept the full `devices/<device>/…` form instead of doubling the prefix, and the system prompt
  states the convention. Two agent loops (recursion limit hit) came from the tools disagreeing about
  where relative paths start.
- `whatsap`: replies to a message written by a named agent (scheduled `target-agent`, `@ai @agent`,
  task-scheduler) are routed back to that agent via `lib/message-owners.ts`; before, the default agent
  got them without the context. The default agent is also told how to treat replies.

## 2026-10-29 — Separate text and vision models (LFM3 vision stack)

- `whatsap-lfm3-stt-tts-vision-docker-compose.yml`: `llama-server` now serves LFM3-1.7B for text;
  new `llama-server-vision` serves LFM3-VL-2B for image turns. `whatsap` routes per model call via
  `lib/vision-routing.ts` (`VISION_BASE_URL`), stripping old images for the text model. Other
  stacks are unchanged.

## 2026-10-29 — On-demand `send_audio` tool

- `whatsap`: new `send_audio` agent tool that voices text from the conversation (a summary, a
  story) with the TTS service and sends it to the current chat as a voice note, only when the user
  asks. Reuses `sendVoiceReply`, so the echo guard applies. Chat resolution from the thread id was
  extracted into `lib/thread-chat.ts` (also used by `get_current_chat`).
- `whatsap`: an `@ai` reply to a message now includes that message's text (or the caption of a
  quoted image/video) in what the agent receives (`lib/quoted-text.ts`); before, only quoted media
  was forwarded, so "@ai make an audio of this" gave the agent nothing to read.

## 2026-10-13 — Fix Whisper `stt` crash-loop and `whatsap` devices dying on Chromium launch timeout

- `whisper-speech-to-text`: `transformers>=4.45` resolved to 5.x on rebuild, which calls
  `torch.accelerator` (absent in the pinned torch 2.5.1), so the service crash-looped on import.
  Pinned `transformers<5`.
- `whatsap`: with all devices launching Chromium at once, puppeteer's 30s launch timeout was
  exceeded, leaving `client.pupPage` null and the scheduler throwing
  `Cannot read properties of null (reading 'evaluate')` every minute. Raised the launch timeout,
  added `--disable-dev-shm-usage` and `shm_size: 1gb`, retry a failed `initialize()` up to 3 times
  (15s apart), and made the scheduler skip devices whose browser isn't up.

## 2026-09-24 — Add a Reconnect button and a QR-scan timeout to `devices-ui`

A disconnected device previously had no way to recover short of restarting the whole `whatsap`
container — added a **Reconnect** button (`devices-ui`'s device page → `POST
/api/devices/:name/reconnect` → `whatsap`'s new internal-API route → `bot.ts`'s new
`reconnectDevice`, which tears down the old client and starts a fresh one against the same
on-disk session). Also, a device sitting on an unscanned QR code no longer stays `pending`
forever: `bot.ts` now starts a one-time 60s timer on the first `qr` event per connection
attempt and flips the device to `disconnected` if it's still pending when that timer fires.

While wiring this up, found that `whatsap/.gitignore`'s unanchored `devices` pattern was
matching *any* directory named `devices` anywhere in the tree, not just the intended
`whatsap/devices/` runtime data — it had been silently excluding `devices-ui`'s own
`pages/devices/` and `server/api/devices/` subtrees from git the whole time (the "Add
Device"/QR-pairing UI and its `qr.png` API route existed only on disk, never committed).
Anchored it to `/devices` and committed the previously-untracked files.

## 2026-09-24 — Document `whatsap`, `devices-ui`, `llama-server`, and `plantuml-renderer` in the user guides

`docs/user-guides/config.md`, `features.md`, and `manual.md` covered the voice-AI stack
(`tts`/`stt`/`qwen-stt`/`ui`) and `ai-extension` well but were missing the `whatsap` WhatsApp bot
itself (chat commands, named agents, skills, scheduled tasks, voice-note auto-transcription),
the `devices-ui` device-management web UI, `llama-server`'s config, and `plantuml-renderer`.
Extended all three docs with that coverage instead of creating new files, to avoid duplicating
the existing WhatsApp-bot section already in `config.md`. Also filled in `MAX_TOKENS`/
`TAVILY_API_KEY`, which `ai-extension/server`'s config table was missing, and noted the
`web_search` tool and Markdown-rendered replies already shipped in `ai-extension`.

## 2026-09-24 — Fix `docker-compose-whatsap.yml` crash-loop on `whatsap`/`ai-extension-server`

Both services crashed on startup with `ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING` when
importing `langchain-agent-kit`. Root cause: pnpm's `file:` protocol packs the dependency's
directory into `node_modules` (copy, not a live symlink to `lib/langchain-agent-kit`), so its
raw `.ts` source physically lives under `node_modules` — and Node's native TypeScript
type-stripping refuses to strip types for anything there, with no override flag. Fixed by
giving `lib/langchain-agent-kit` a `build` script (`tsc -p tsconfig.build.json`) that compiles
`src/*.ts` to `dist/*.js`, pointing `package.json`'s `exports`/`types` at `dist`, and building
it in both `whatsap/Dockerfile` and `ai-extension/server/Dockerfile` (via `npm --prefix
/lib/langchain-agent-kit install --include=dev && npm --prefix /lib/langchain-agent-kit run
build`, before the consumer's own `pnpm install`) so the packed dependency only ever contains
compiled JS. Also added `lib/langchain-agent-kit/.npmignore` (just `node_modules`) — pnpm's
local-path packing follows `.gitignore`/`.npmignore` rather than `package.json`'s `files`
field, so `dist` being in `.gitignore` (for git purposes) was otherwise excluding it from the
pack too.

## 2026-09-22 — Extract langchain-agent-kit shared package

`whatsap/` and `ai-extension/server/` each ran their own copy of frontmatter parsing, the
skills progressive-disclosure middleware, and model-call logging — copies that had drifted
(`whatsap`'s skill-middleware gained multi-agent `extraDirs`/`allowedSkills` support that
`ai-extension`'s never got). Extracted all three into `lib/langchain-agent-kit/`, a shared
TypeScript package consumed via a `file:` dependency by both. No behavior change to either
agent. See `docs/superpowers/specs/2026-09-22-langchain-agent-kit-extraction-design.md`.

File/directory/bash tools remain project-specific for now (deferred to a follow-up PR —
they take different shapes between the two agents).

## 2026-11-05 — `@ai list groups` and `@ai save <channel> members`

New local WhatsApp commands (no agent call). `list groups` shows group chats only; `save <channel> members` writes a group's member list to `devices/<device>/channels/<channel-name>/members.md`. Helpers in `whatsap/lib/channel-members.ts` (vitest-covered); handlers in `whatsap/bot.ts`, verified by hand against a live client.

## 2026-11-08 — Voice replies no longer fall back to text for long answers

`lfm3-audio` rejects `/tts` text over 1500 chars (413), so any long agent reply was sent as text instead of a voice note. `whatsap/lib/voice-reply.ts` now splits the text at sentence boundaries (`TTS_CHUNK_CHARS`), synthesizes each piece and joins them with ffmpeg; replies over `TTS_MAX_TOTAL_CHARS` still fall back to text.

## 2026-11-08 — my_read_file no longer overflows the model context

The agent read `logs.txt` (~25 MB) whole while looking for text to summarise, producing a ~10M-token request that llama-server rejected (`exceeds the available context size`), so the user got "Sorry, something went wrong". `my_read_file` now returns at most `READ_FILE_MAX_BYTES` (default 20000) per call, with a notice and an optional `offset` to page on (`whatsap/lib/read-file-slice.ts`).
## 2026-11-08 — Kokoro-82M TTS stack

New `kokoro-tts/` service (FastAPI, `hexgrad/Kokoro-82M` v1.0) exposing the same `/tts` contract as `lfm3-audio`, and `whatsap-lfm3-stt-tts-vision-kokoro-docker-compose.yml` (a copy of the stt-tts-vision stack with `TTS_URL` pointed at `kokoro-tts`; `lfm3-audio` remains for STT). Breeze TTS 2 and Step-Audio-EditX variants were deferred.

## 2026-11-24 — Replay logged turns with another model, in a sandbox

New `/models` page (model configurations: name, model, base URL, API key), a **Reasoning Model** column and **Replay of** link in `/logs`, and a `/replay/<turn>` screen that re-runs a turn's first message with a chosen model. The replay agent gets mock tools only (`whatsap/tools/replay/`), seeded from the original turn's logged tool results, so it cannot message, mail, write real files or run bash; its mock chat, files and mailbox are shown with six reusable components (`MockChat`, `MockFileList`, `MockFileView`, `MockInboxList`, `MockSentList`, `MockEmailView`). `turns` gained `reasoning_model` and `replay_of`; `agent.ts`/`named-agents.ts` now expose `buildDefaultAgent`/`buildNamedAgent` factories. Design: `docs/superpowers/specs/2026-11-24-log-replay-sandbox-design.md`; decision: `docs/architecture/adrs/2026-11-24-log-replay-sandbox.md`.

## 2026-11-24 — Replays can delegate to named agents

`delegate_to_agent` now works inside a replay: the named agent runs with its own `agent.md` prompt, skills and `allowed-tools`, the replay model and the sandbox's mock tools, logged as a child turn. `agent-delegation-middleware.ts` exposes `createAgentDelegationMiddleware(runAgent)`; new `lib/replay/delegate.ts`; mocks for `post_queue_prompt`/`post_run_pipeline`; `list_available_agents` stays real. Fixed the replay mock named `my_list_directory` — the real tool is `list_directory`, so named agents allowed it lost it. A test now checks every named agent's allowed-tools exist in a replay.

## 2026-11-25 — Replays copy the files the original run accessed

Before a replay starts, `whatsap/lib/replay/copy-accessed.ts` copies the files the original turn (and its child turns) read, plus the files of directories it listed or checked, from the device's real directory (`devices/<device>/`) into the sandbox, so the replayed agent sees complete files instead of the truncated slice kept in the log. Files the original run wrote itself are not copied (logged content is kept); files missing on disk fall back to the logged content. Limits: 1 MB per file (`REPLAY_COPY_MAX_FILE_BYTES`), 100 files per listed directory; PDFs are copied as extracted text. Read-only on disk.

## 2026-11-27 — New `enem-essay-coach` agent

`whatsap/agents/enem-essay-coach/agent.md`: a coach for argumentative writing that evaluates essays with the criteria of the Inep "Cartilha do Participante — A Redação do Enem 2026": the zero-score check (fuga ao tema, wrong text type, 7 lines or fewer, identification, disconnected parts…), the five competencies with their six levels (0–200, total 0–1000), the tangenciamento caps, "repertório de bolso" vs productive repertoire, the five-element intervention proposal (ação, agente, meio, efeito, detalhamento) and the human-rights rule. Feedback gives evidence per competency and concrete rewrites of single sentences, never whole essays; progress is kept in `enem-essay-coach-progress.md` in the device's memory directory. Scores are practice estimates, not official grades. Reach it with `@ai @agent enem-essay-coach …`.
