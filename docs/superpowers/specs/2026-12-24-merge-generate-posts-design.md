# Merge generate-posts into this repository

## Intent

Keep the WhatsApp bot and the post pipeline in one repository.

## Approaches

- `git subtree` merge: one repository, and the history stays. **Selected.**
- Plain copy: a simpler log, but the history stays only in the old repository.
- Submodule: rejected, because there are still two repositories.

## Design

- Merge `main` of `TryYourIdeas/generate-posts` into `generate-posts/`. Its other branches stay in the old repository.
- Copy the untracked and ignored files (`.env`, `output/`, prompt files). Do not commit them.
- Change `../generate-posts` to `./generate-posts` in the Compose file and the documents.
- Keep the old folder as `generate-posts.old`. Do not change its GitHub repository.

## Domain model

No change.
