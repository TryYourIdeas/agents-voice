# ADR: Compact conversations after the reply, with pluggable strategies

Date: 2026-12-14 · Status: implemented on `feat/conversation-compaction`

## Context
Conversations grew until the model's context limit (a specialist failed at 33,187 of 32,768 tokens), and nothing saved
said who the user was: an agent called them by their manager's name.

## Decision
- A runner (`whatsap/lib/compaction/`) compacts a thread after the turn, queued with that thread's turns. Rejected:
  compacting before the answer (delays replies on a local model); a scheduled job (history lives in the bot's process);
  LangChain's `summarizationMiddleware` (summary stays in the history, no plugins).
- Strategies only select and extract. The runner saves to disk first, then removes, so a strategy cannot lose data.
- Memory is append-only Markdown; a model never rewrites it, because it drops parts.
- Saved facts about the user are not put in group chats or scheduled runs.

## Consequences
One extra model call every few exchanges. Messages not yet compacted are still lost on restart.
