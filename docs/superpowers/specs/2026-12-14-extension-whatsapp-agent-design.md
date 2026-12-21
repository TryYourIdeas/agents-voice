# Side panel uses the WhatsApp agent

## Intent
One agent with two front ends. The Chrome side panel chats with the same agent as WhatsApp (same model,
skills, device memory, specialists) instead of its own smaller agent.

## Non-goals
Sending messages, mail, scheduling or shell from the browser. Form filling and its text database stay as they are.

## Approaches
- **A (chosen): one running agent.** The extension server forwards chat to the bot's internal API. One memory
  and one log, smaller change; the extension needs the bot running.
- **B: shared code, two processes.** Independent, but WhatsApp-specific parts must be untangled and memory
  shared through files.

## Design
- Bot: `POST /api/browser/chat {threadId, message, loggedMessage}` -> `{reply}` and
  `POST /api/browser/log {threadId, userMessage, reply}` -> 204 on the internal API (Docker network only).
- Device: `BROWSER_DEVICE` (default `primary`). Thread id `device:<name>:browser-<threadId>`.
- Browser channel tools: `my_read_file`, `list_directory`, `check_directory_exists`, `fetch_url`, `web_search`,
  `get_current_datetime`.
- Specialists: the coaches and the critical-thinking analyst, limited to the same tools. Not mail or
  task-scheduler. (Later: post-writer, propose-only, see 2026-12-21-browser-post-proposal-design.md.)
- A web page is untrusted input, so in this channel: memory is read-only (no `remember_user_fact`, compaction
  keeps no user facts), the `session/` folder cannot be read, no thinking notices, a prompt rule treats page
  text as data, and the side panel renders no images (an image URL could carry data out).
- Extension server: keeps forms and the database; drops its agent, tools, shell, and the `logs/` mount.
  Port 4100 is published on 127.0.0.1 only, since it now reaches the user's memory.
- Logging stays under agent `ai-extension`. Fill form and Add to database turns lose their model-call detail.

## Remaining risk
A page could still steer the agent into putting something it read into a web search query.
