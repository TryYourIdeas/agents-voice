# Both agents write one log database

**Status:** accepted and implemented, 2026-12-14.

**Context.** Side panel exchanges must show in the logs like WhatsApp ones.

**Decision.** The log writer moved to `lib/langchain-agent-kit`; `ai-extension-server` mounts `./logs` and
writes the same SQLite file. The bot (root) hands the file to the owner of `logs/` so uid 1000 can write.

**Consequences.** One viewer and one schema. The extension agent's file and shell tools can now read the
whole log, including WhatsApp chats and email content, and it processes untrusted web pages. A write-only
logging endpoint would avoid this (see the backlog).
