# Saved stories — design

Date: 2026-12-20. Status: implemented.

## Intent

Let a user keep the stories the story coach has graded and get them back from the chat.

| Command | Effect |
|---|---|
| `@ai save the last graded story [as <name>]` | Keep the chat's last graded story |
| `@ai list stories` | Numbered list of the chat's saved stories |
| `@ai read the story <name or number>` | Send that story to the chat |
| `@ai delete story <name or number>` | Remove it |

## Goals and non-goals

- Covers stories the user tells the coach **and** story-builder stories.
- A told story is kept in the user's exact words.
- Each chat sees only its own saved stories.
- Not covered: these commands as voice notes or in the browser side panel; editing or renaming a saved
  story; joining a story told over several messages; importing files already in `stories/`.

**Anti-goal:** a story that is reworded, mixed up with another chat's, or deleted by the wrong number without
the reply saying which one went.

**Limit of the per-chat rule:** it applies to the four commands. The default agent's file and shell tools can
still read any file of the device, so it is not a security boundary.

## Approaches (capturing a told story)

- **A. Code captures it when the coach grades (chosen).** Exact words, no model step to forget. Keeps only one
  message.
- **B. The coach calls a "record story" tool.** Could join several messages; a model may skip it or reword.
- **C. A model digs it out of history at save time.** No change to coaching; history is compacted and reset.

## Design

### Capture (`callNamedAgent`, after a `story-coach` turn)

A reply is a **grade** when it has an `Overall: N/10` line and a `Hook` score row, so a later "why 7/10?" does
not count. On a grade, the chat's **last graded story** becomes: the story, the score, the feedback, the time.

The story is the user's own words. The `[The user is replying to…]` block that `withQuotedText` appends is
removed. If what is left is under 30 words and the quoted text is longer and is not itself coach feedback, the
quoted text is the story ("@ai grade this" as a reply to a story). If neither reaches 30 words, nothing is
captured.

Not captured: scheduled runs, story-builder review threads (`…:story-review`), replays and the side panel
(neither of the last two goes through `callNamedAgent`).

**Delegation:** when the default agent delegates to `story-coach`, the coach receives the user's original message
followed by the model's task as context; only the user's message can be captured. Other specialists are unchanged.

**Stale stories:** a new grade with no usable story replaces the last graded story with an empty one, and `save`
says it could not be captured. A reply repeating the previous score table is not a new grade.

A command is a single line. `read`/`delete` text that matches nothing and reads like a sentence goes to an agent.

### Story-builder stories

The builder saves its final version with a new named-only tool, `save_built_story(title, theme, story, review,
score)`, instead of `my_write_file`. Code picks the file name (never overwriting) and the chat from the thread.
A scheduled run files the story under the task's destination chat. The new story also becomes the chat's last
graded story, so `save` answers "already saved as …". Replay gets a mock of the tool.

### Storage

```
devices/<device>/stories/<chat>/<slug>-YYYY-MM-DD.md   saved stories
devices/<device>/stories/<chat>/last-graded.json       one, replaced by each new grade
```

A story file has frontmatter (`title`, `source: told|built`, `score`, `saved-at`), the story, and the
feedback. It survives restarts.

### Commands

Parsed and answered by code in `bot.ts`, before any agent, case-insensitive; `the`, `my` and `graded` are
optional. Added to `@ai help`.

- **Save:** the name is `<name>`, else the builder's title, else the first six words. Saving the same graded
  story twice replies with the existing entry. With nothing captured, says so.
- **List:** oldest first, so numbers do not move when a story is added: number, name, score, date, told/built.
- **Read / delete:** a number, or a name (exact, else a unique partial match). Several matches: list them and
  do nothing. Delete is immediate, with no confirmation, and replies with the name removed. Numbers after it
  shift down.

### Code layout

- `lib/story-rules.ts` — pure: command parsing, grade detection, story extraction, finding by name or number.
- `lib/story-store.ts` — file adapter.
- `tools/save-built-story.tool.ts`, `agents/story-builder/agent.md`, `named-agents.ts`, delegation
  middleware, `bot.ts`, replay mocks.

## Domain model

- **Context:** Story Library (new, supporting). Customer of Conversation and Agent Catalogue.
- **Aggregate:** `StoryCollection` (`DeviceName`, `ChatId`): saved stories plus at most one last graded story.
- **Terms:** Graded story, Last graded story, Saved story.
- **Commands:** `recordGrade`, `saveStory`, `listStories`, `readStory`, `deleteStory`.
- **Events:** none in code.

## Testing

Vitest for the rules, store, tool, capture and delegation; TDD. The WhatsApp command handling is checked by
hand against the running container, as this project does for `bot.ts`.

## Left to the builder

Reply wording, slug rules, and how the original message reaches the delegation tool.
