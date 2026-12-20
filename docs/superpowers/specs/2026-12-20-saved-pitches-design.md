# Saved pitches — design

Date: 2026-12-20. Status: proposed. Builds on `2026-12-20-saved-stories-design.md`.

## Intent

Let a user keep the pitches the pitch coach has graded, and the pitches the pitch-builder writes, and get them
back from the chat, the way stories already work.

| Command | Effect |
|---|---|
| `@ai save the last graded pitch [as <name>]` | Keep the chat's last graded pitch |
| `@ai save this pitch as <name>: <pitch>` | Keep the user's own text, not reviewed |
| `@ai list pitches` | Numbered list of the chat's saved pitches |
| `@ai read the pitch <name or number>` | Send that pitch to the chat |
| `@ai delete pitch <name or number>` | Remove it |

## Goals and non-goals

- Same rules as saved stories: exact words, one collection per chat, numbers by age, never overwritten, delete
  is immediate and names what went, a command is one line (except `save this pitch`).
- Covers pitches told to the pitch coach **and** pitch-builder pitches.
- Not covered: voice notes or the side panel as command input; editing or renaming; importing files.
- **Versions (decided by the user, option A):** each saved version is its own entry. Retelling a pitch and saving
  again adds a new entry; the same exact text is saved once. Nothing is joined, replaced or compared.

## Approaches

- **A. One library with a practice kind (chosen, my call).** The story code takes a `kind` (`story` | `pitch`):
  command words, folder, grade detection by coach, minimum words and the builder's save tool follow from it.
  One set of rules and tests; a later kind (essay, math) is one more entry. Costs a rename of `story-*` files.
- **B. Copy the story files for pitches.** Fastest, but about 400 lines are duplicated and the two drift.
- **C. Only the commands, saving by file tools.** What the pitch-builder does today; nothing reads those files.

## Design

### Kind

`PracticeKind = "story" | "pitch"`, with a small table per kind: coach agent (`story-coach`, `pitch-coach`),
folder (`stories`, `pitches`), minimum words (30, 20 `ASSUMED`), review-thread suffix (`:story-review`,
`:pitch-review`), words in replies ("story"/"pitch"). Rules and store take the kind; `StoryCommand` becomes
`PracticeCommand` with a `kind` field.

### Capture

After a `pitch-coach` turn, the same grade rule applies: an `Overall: N/10` line and a Hook score row (the pitch
coach's table has "Hook / Opening", so the row test needs no change). Same exceptions (scheduled runs, review
threads, replays, side panel), same "repeated score table is not a new grade", same stale rule. Delegation from
the default agent to `pitch-coach` passes the user's own message as it does for `story-coach`. A chat's last
graded story and last graded pitch are separate files and never replace each other.

### pitch-builder

It saves with a named-only tool `save_built_pitch(title, theme, pitch, review, score)` (the same factory as
`save_built_story`), replacing its `my_write_file` saving step. `theme` carries the pitch type, audience and
goal. The word count and speaking time stay in the saved text. A scheduled run files it under the task's
destination chat. Replay gets a mock.

### Storage

```
devices/<device>/pitches/<chat>/<slug>-YYYY-MM-DD.md   saved pitches
devices/<device>/pitches/<chat>/last-graded.json       one, replaced by each new grade
```

Same file format as stories. Files the pitch-builder wrote earlier to `pitches/<slug>.md` are not touched and
not listed (none exist on the running device).

### Commands

Parsed in code in `bot.ts`, before any agent, case-insensitive, with the same optional words as the story
commands. Added to `@ai help`. `read the pitch …` or `delete pitch …` that matches nothing and reads like a
sentence goes to an agent.

### Code layout

Rename `lib/story-{rules,store,commands,capture}.ts` and tests to `lib/practice-*.ts`, and
`tools/save-built-story.tool.ts` to `tools/save-built-piece.tool.ts` (exporting both tools). Story behavior must
not change: the existing story tests pass unchanged apart from the new `kind` argument.

## Domain model

- **Context:** the Story Library becomes the **Practice Library** (supporting), still a customer of Conversation
  and Agent Catalogue.
- **Aggregate:** `PracticeCollection` (`DeviceName`, `ChatId`, `PracticeKind`): saved items and at most one last
  graded item.
- **New terms:** Practice kind, Graded pitch, Last graded pitch, Saved pitch.
- **Commands:** as for stories, per kind. **Events:** none in code.
- Docs updated with this spec, marked PLANNED.

## Testing

Vitest, TDD. Pitch cases for parsing, capture of a real pitch-coach table, the builder tool, kind separation
(a pitch grade never replaces the last graded story), and every existing story test still green. The WhatsApp
side is checked by hand in the running container.

## Left to the builder

Reply wording, the exact kind table shape, and how the builder tool is shared.
