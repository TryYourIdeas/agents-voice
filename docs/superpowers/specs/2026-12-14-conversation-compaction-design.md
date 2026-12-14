# Conversation compaction: design

Size: a project. It changes the state of every agent's conversations in `whatsap/`.

## Intent

Conversations grow until the model's context limit is hit (the pitch-coach failed at 33,187 of 32,768 tokens).
Old messages should be turned into saved notes and removed. Facts must survive restarts and be right: an agent
called the user "Humberto", the name of the user's manager, because nothing saved said who was who.

## Goals

- When a conversation reaches 10 messages, save what matters from the oldest ones and remove them.
- Saved memory survives restarts.
- The user never waits for compaction before getting a reply.
- New strategies can be added without changing the agents or the runner.

## Non-goals

- Keeping the not-yet-compacted messages across a restart (the history stays in process memory, as today).
- Token-based triggers, `ai-extension`, scheduled task runs (one-off threads) and replays.

## Anti-goals

- Losing information: nothing is removed unless its notes are on disk.
- A model rewriting saved memory and dropping parts of it.

## Approaches considered

| Approach | Trade-off |
| --- | --- |
| **After the reply is sent (chosen)** | No wait for the reply; needs a per-conversation lock. |
| Before the agent answers | Simplest; delays every few replies by a model call. |
| Scheduled background job | History lives in the bot's process, so more moving parts and no gain. |

LangChain's `summarizationMiddleware` was rejected: the summary stays in the history, it runs before the model
call, and it has no plugins.

## Design

### Counting (decided)

A message is something the user or the agent says. Tool calls, tool results and text-less steps do not count,
and are removed with the exchange they belong to. An exchange is a user message and everything up to the next one.

### When and how much

At 10 counted messages, the oldest 5 are compacted, rounded up to whole exchanges (usually 6, leaving 4), so a
tool call is never separated from its result. *(Rounding is my call.)*

### Plugin contract (`whatsap/lib/compaction/`)

```ts
interface CompactionStrategy {
    name: string;
    /** How many of the oldest messages to compact now; 0 = not yet. */
    select(messages: BaseMessage[]): number;
    /** What to keep from them. Does not touch the conversation or the disk. */
    extract(input: { messages: BaseMessage[]; userFacts: string; notes: string; model: BaseChatModel }):
        Promise<{ userFacts: string[]; notes: string[] }>;
}
```

Strategies are registered by name and chosen with `CONVERSATION_COMPACTION_STRATEGY`. The runner owns reading
and saving memory and removing messages, so a strategy cannot lose data by mistake.

First strategy, `extract-notes`: one model call asking for new facts and notes as two lists, with the rule to say
who each person is (the user, or someone the user mentions) and never to guess the user's name.

### Memory on disk

- `devices/<device>/memory/user-facts.md`: the user's name, preferences, and the people they mention with their
  role. Added to every agent's system prompt.
- `devices/<device>/memory/conversations/<agent>-<chat>.md`: what happened in that conversation (topics, versions,
  scores, what is pending). Added to that agent's system prompt in that chat only.
- Both are append-only, one dated line per item, exact duplicates skipped. A newer line wins over an older one.
  The conversation file is capped at 8,000 characters, dropping the oldest lines. *(My call.)*
- In group chats nothing goes to `user-facts.md`, because several people talk there. *(My call.)*

### Saving facts right away

Short chats never reach compaction, so every agent has an append-only `remember_user_fact` tool and is told to use
it for the user's name and who people are as soon as the user says it. Saved user facts are not put in the prompt
of group chats (others read the reply) or of scheduled runs (no known chat).

### Running it

After an agent's reply is ready, compaction for the conversations used in that turn starts in the background,
including a specialist's conversation after a delegation, and only once the whole turn is done. The next message
in a conversation waits for its compaction to finish.

### Failures

If the model call fails or its answer cannot be read, nothing is removed, the error is logged, and it is tried
again after the next reply. Extra tracing is behind `NUXT_ADD_DEBUG_LOGS`.

### Clear session

Deletes that chat's conversation files. Keeps `user-facts.md`.

## Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `CONVERSATION_COMPACTION_STRATEGY` | `extract-notes` | Strategy name; `none` turns compaction off |
| `CONVERSATION_COMPACTION_TRIGGER` | `10` | Counted messages that start compaction |
| `CONVERSATION_COMPACTION_COUNT` | `5` | Oldest counted messages to compact (before rounding) |

## Tests

Vitest with a scripted model: counting and whole-exchange rounding, registry, facts and notes written and not
duplicated, nothing removed on failure, group chats, the next message waiting, memory present after a new process,
and clear session.

## Left to the builder

File and function names, prompt wording, and the docs updates (`features.md`, `config.md`, `manual.md`,
`changes.md`, an ADR).
