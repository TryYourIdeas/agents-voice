# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A WhatsApp bot (via `whatsapp-web.js`) that forwards `@ai`-prefixed messages to a LangChain agent backed by Anthropic's Messages API (via `@langchain/anthropic`'s `ChatAnthropic`). There is no build step: dependencies are TypeScript files executed directly by Node's native TS support (this repo runs on Node v26).

## Commands

- Install deps: `(cd ../lib/langchain-agent-kit && npm install && npm run build) && pnpm install` (pnpm workspace, pinned to `pnpm@10.30.0`; `onlyBuiltDependencies: [puppeteer, whatsapp-web.js]` in `pnpm-workspace.yaml` since `whatsapp-web.js` drives Puppeteer). The `langchain-agent-kit` build step is required — its `file:` dependency is packed by pnpm into `node_modules` as a real copy (not a symlink back to `lib/`), and Node's native TS type-stripping refuses to strip types for anything under `node_modules`, so the shared lib must already be compiled to `dist/*.js` before `pnpm install` packs it.
- Run the actual bot (WhatsApp client + agent wiring): `node index.ts` — **not** `pnpm start`/`node coordinator.ts`; see "Standalone/experimental scripts" below.
- First run requires scanning a QR code (printed to terminal via `qrcode-terminal`) to authenticate the WhatsApp Web session.
- Requires `ANTHROPIC_API_KEY` and `ANTHROPIC_MODEL` set (e.g. via `.env`, see `env.example`) — `agent.ts` throws at import time if `ANTHROPIC_MODEL` is missing.
- Unit tests: `pnpm test` (`vitest run`) / `pnpm test:watch` (`vitest`, watch mode). `vitest.setup.ts` (registered via `vitest.config.ts`) defaults `ANTHROPIC_MODEL` to a placeholder so the suite doesn't require a real `.env` — needed because some pure-logic modules (e.g. `scheduler.ts`) transitively import `shared.ts`, which throws at import time if that var is unset. Tests live next to the code they cover, as `*.test.ts`.

## Development Conventions

- **Add automated unit tests (vitest) for new functionality.** New pure-logic modules (tools, `lib/*.ts` helpers, parsing/scheduling logic, etc.) should ship with a `*.test.ts` file alongside them, following the pattern in `lib/tasks.test.ts` and `scheduler.test.ts` — cover the success path plus the edge/error cases that matter (e.g. missing input, collision handling, not-found). Code that only makes sense against the live WhatsApp client or a real Anthropic call (e.g. `index.ts`'s message handlers) is verified by hand against the running containers instead, per this project's established practice — don't force a unit test where a real dependency can't be reasonably faked.

## Architecture

**Message flow:** `index.ts` is the entrypoint. It boots one bot per active device (`lib/devices.ts`, `devices/<name>/device.md`), starts the scheduler, the device-onboarding poller and the internal HTTP API (`internal-api.ts`, port 3401). `bot.ts` (`createDeviceBot`) owns the WhatsApp client of a device and handles `message_create`: mail confirmation, `!ping`, voice notes from allow-listed chats, and `@ai` messages. Built-in commands are matched in code; `@ai @agent <name>` goes to a named agent (`named-agents.ts`); other text goes to the default agent, or to the named agent that wrote the quoted message (`lib/message-owners.ts`). Replies are sent by `lib/send-agent-response.ts`. See `../docs/domain/model.md` for the routing order.

**The agent (`agent.ts`):** built with `createAgent` (LangChain) and `ChatAnthropic`, with one conversation thread per device and chat, and the system prompt `prompts/executer-system.md`. Its tools cover files and directories, shell, URL fetch, web search, date/time, memory, delegation and more (see `agent.ts`). Middleware includes agent logs, compaction, vision routing, the progress notice, the fetch-URL guard and the tool budget. Two of the middlewares come from the shared `langchain-agent-kit` package (`../lib/langchain-agent-kit/`, see its README):
- `createSkillMiddleware("./skills")` — a progressive-disclosure "skills" system for the *agent itself* (distinct from Claude Code's own Skill tool). At load time it scans every subdirectory of `./skills/` (plus any `extraDirs` a caller passes — `named-agents.ts` layers an agent-specific skills directory this way) for a `SKILL.md`, parses the `name`/`description` out of its frontmatter, and injects a `## Available Skills` list into the system prompt. It also exposes a `load_skill` tool the agent can call to pull a skill's full body into context on demand.
- `createLogModelCallMiddleware({ prefix: "[Middleware]" })` — logs before/after every model call to the console.

Frontmatter parsing (`parseFrontmatter`/`parseMetadataField`/`parseMetadataListField`, used here by `named-agents.ts`, `device-onboarding.ts`, `lib/devices.ts`, and `lib/tasks.ts` for `agent.md`/`SKILL.md`/task/device files) also comes from `langchain-agent-kit` rather than a local `middleware/frontmatter.ts` — see `../docs/superpowers/specs/2026-09-22-langchain-agent-kit-extraction-design.md`.

**`prompts/executer-system.md`** is the agent's system prompt: workflow, delegation, language, assumptions, web sources, audio, files and paths, and replies.

**Browser side panel (`browser-agent.ts`, `browser-api.ts`):** the Chrome extension's chat is this agent in a restricted "browser" profile: only the tools in `BROWSER_TOOL_NAMES`, the specialists in `BROWSER_AGENTS`, read-only memory, `prompts/browser-channel.md`. Web page text reaches it, so adding a tool that writes, sends or runs anything there needs a confirmation step in the panel. The one acting specialist offered there is `post-writer`, and only with `post_propose` (records a proposal; the user's Confirm in the panel starts the run: `lib/pending-post.ts`, `lib/post-runs.ts`, `/api/browser/post/*`).

**Outbound Sharing (`lib/outbox*.ts`, `outbox-api.ts`, `tools/queue-message.tool.ts`):** an agent only queues a message (`OUTBOX_DIR`, default `/s3/outbox`, not scoped to a device so the file tools cannot reach it). Only the web UI (`/share`) sends it, through `/api/outbox*` on the internal API with the header `x-outbox-token` (`OUTBOX_UI_TOKEN`). Do not give an agent a way to send from the outbox. `execute_bash` does not get the `OUTBOX_*` variables. See `../docs/domain/model.md` §4c.

**Job announcements (`jobs-api.ts`, `lib/job-announcement.ts`):** `ai-extension-server` asks the bot to e-mail new job
postings and post them in the Jobs chat (`/api/jobs/*`, header `x-jobs-token`, `JOBS_*` settings). Code writes the text
and the settings give the recipients; no agent takes part. `execute_bash` does not get the `JOBS_*` variables. See
`../docs/domain/model.md` §4d.

**`tools/*.tool.ts`:** LangChain `tool()` wrappers with Zod schemas. File and directory tools resolve paths inside the calling device's own directory through `lib/device-storage.ts` (`/s3/...` paths go to S3). `execute-bash.tool.ts` shells out via `child_process.exec` with no sandboxing.

**Standalone/experimental scripts not wired into `index.ts`:**
- `client.ts` — the old single-device client setup; `bot.ts` replaced it.
- `coordinator.ts` — a self-contained duplicate of the raw WhatsApp client + message handlers (no agent wiring); this is what `pnpm start` currently runs, but it's not the file that integrates the AI agent.
- `deep-researcher.ts` — a separate one-shot script using `deepagents`' `createDeepAgent` with a `webSearch` tool, driven by the instructions in `research-topic.md`, writing findings out to a `deep-agents.md` file. Still uses `ChatOllama` directly — not part of the Anthropic migration.
- `example.js` — a large (~90KB) generated/bundled file; not meant to be hand-edited.

**`skills/`** holds skill packs (`SKILL.md` + supporting `scripts`/`references`) consumed by `skillMiddleware`, e.g. `git-tasks`, `topic-research`, `vite-unit-tests`, `effective-prompt-writing`, `skill-generator`. These are content for the LangChain agent's own skill system, not Claude Code skills.

**Scheduled tasks (`tasks/`, `scheduler.ts`, `lib/tasks.ts`):** one-off or
recurring tasks that run an agent on a schedule and deliver the result to a
WhatsApp chat. Each active task is a file under `devices/<device>/tasks/` (frontmatter +
body, same convention as `agent.md`/`SKILL.md`, parsed with
`langchain-agent-kit`); `tasks/index.md` and `tasks/archive/index.md`
are regenerated display listings, not a second source of truth.
`scheduler.ts` polls `tasks/` every `SCHEDULER_POLL_INTERVAL_MS` (default
60s, started from `index.ts`) and fires
anything due on a connected device (a failed run waits 10 minutes before the
next try), using `cron-parser` for recurring schedules. A dedicated
`task-scheduler` named agent (`agents/task-scheduler/agent.md`, using the
`cron-scheduling` skill) owns task creation via three tools
(`create_scheduled_task`/`list_scheduled_tasks`/`cancel_scheduled_task`) and
is responsible for validating task details and asking clarifying questions
rather than guessing — see
`docs/superpowers/specs/2026-09-07-scheduled-task-execution-design.md` for
the full design. Reachable via `@ai schedule <text>`, `@ai list tasks`,
`@ai cancel task <name>`, or natural chat delegation through
`middleware/agent-delegation-middleware.ts`.

**Story builder (`agents/story-builder/`, `consult_story_coach` in `named-agents.ts`):** writes a story, has `story-coach` review it through the named-agent-only `consult_story_coach` tool (the one allowed agent-to-agent call; the coach has no such tool, so no loops; in a replay the runner is injected so the coach runs in the sandbox with the replay model — tools that only call another agent are never mocked, only tools that change something are), and saves it with `save_built_story` into the chat's saved stories.

**Saved stories and pitches (`lib/practice-{rules,store,commands,capture}.ts`, `PracticeKind` = story | pitch):** `callNamedAgent` notes each `story-coach` / `pitch-coach` grade as the chat's last graded story / pitch (user's exact words); `@ai save the last graded story|pitch`, `save this story|pitch as <name>: <text>`, `list stories|pitches`, `read the story|pitch` and `delete story|pitch` are answered by code in `bot.ts` before any agent. Files: `devices/<d>/stories/<chat>/` and `devices/<d>/pitches/<chat>/`.

**Pitch builder (`agents/pitch-builder/`, `consult_pitch_coach`):** same pattern as the story builder, reviewed by `pitch-coach`, saved with `save_built_pitch` into the chat's saved pitches; never invents business facts.

**Yahoo mail (`agents/mail/`, `lib/yahoo-mail.ts`, `lib/pending-mail.ts`, `tools/yahoo-mail.tool.ts`):** a `mail` named agent lists, finds and reads Yahoo mail (IMAP: headers-only list, one message at a time in pages) and queues drafts/replies; the three tools are named-agent-only (`namedOnlyTools` in `named-agents.ts`). The agent cannot send: `bot.ts` sends a queued draft (SMTP + copy to Sent) only when the human replies `yes` in the chat. Needs `YAHOO_EMAIL`/`YAHOO_APP_PASSWORD`. Reachable via `@ai mail <text>` or delegation. See `docs/yahoo-mail.md`.

**Agent logs (`../lib/langchain-agent-kit/src/agent-logs*.ts`, re-exported by `lib/agent-logs.ts` and `middleware/agent-logs-middleware.ts`):** every agent run is recorded in a SQLite DB (`../logs/agent-logs.db`, `node:sqlite`): `turns` (user message → final reply, sub-agent turns linked by `parent_turn_id`) and `events` (model responses, tool calls/results). For later analysis of agent quality; contains private data, git-ignored. See `docs/agent-logs.md`.

**`devices/<name>/session/`** holds `whatsapp-web.js` `LocalAuth` session state (authenticated WhatsApp Web credentials) — treat as sensitive, do not print or transmit its contents.

**`devices/<name>/logs.txt`** (and the old `logs*.txt` in this folder) are append-only dumps of raw WhatsApp events, including message bodies and sender metadata — treat as containing user data.

## Known issues

`tools/web-search.tool.ts` previously had a Tavily API key hardcoded in plaintext; it's now read from `TAVILY_API_KEY` in `.env` (see `env.example`). The key value itself was exposed in the source for a period and should still be rotated in the Tavily dashboard.
