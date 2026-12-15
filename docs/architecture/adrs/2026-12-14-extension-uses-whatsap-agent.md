# ADR: the Chrome side panel uses the WhatsApp agent

**Status:** accepted. Supersedes the extension's own agent and `2026-12-14-shared-agent-log.md`'s second writer.

**Decision:** the extension server forwards chat and log entries to the bot's internal API. The bot runs a
restricted "browser" profile of its agent (read-only tools, read-only memory).

**Why:** one agent to maintain, one memory and log; the extension container no longer needs a shell or the
log folder.

**Consequences:** chat needs the bot running. Bot and extension server must be on the same Docker network.
Details: `docs/superpowers/specs/2026-12-14-extension-whatsapp-agent-design.md`.
