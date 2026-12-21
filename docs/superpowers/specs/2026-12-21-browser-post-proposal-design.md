# Create a post or animation from the Chrome side panel

Status: implemented 2026-12-21

## Intent
Asking the side panel for "an animated post about X" ran nothing useful: the panel's agent had no post tool, because
`post-writer` acts for the user and page text reaches that channel. The panel should reach the same generate-posts
pipeline as WhatsApp (`post-image`, `post-animation`), **without letting a web page start it**.

## Domain model
- **Context:** Browser Channel (supporting) → Agent Catalogue (`post-writer`) → generate-posts (external, published
  language `POST /api/v1/runs`).
- **Aggregate `PostProposal`** (same shape as `PendingDraft`). Invariants: the agent only proposes; the user's Confirm
  starts the run; the id is made in code and never shown to the model; the user sees the full prompt; one per
  conversation; 15 min TTL; an animation is never published; one run at a time.
- **Commands:** `propose` (`post_propose`), `confirm(publish?)`, `discard`. **Events:** `PostProposed`, `PostConfirmed`,
  `PostDiscarded`, `PostProposalExpired`. **New terms:** post proposal, post run (see `docs/domain/glossary.md`).

## Approaches
- **A (chosen): propose, then Confirm in the panel.** `post-writer` is offered in the panel with `post_propose` instead
  of `post_generate`. The bot keeps the proposal; the panel shows the prompt with Confirm / Cancel and a publish
  checkbox; Confirm sends the proposal id; the bot starts the run and the panel polls its progress.
- B: give the panel `post_generate` directly. Rejected: a page could steer the agent into running the pipeline and
  publishing a draft.
- C: keep the cut and only explain it. Rejected by the user.

## Design
- Bot `browser-api.ts`: `POST /api/browser/post/{state,confirm,discard}` (state -> `{proposal?, run?}`; confirm -> 202
  `{run}`, 404 expired/forged id, 409 another run going).
- `lib/pending-post.ts` (proposal), `lib/post-runs.ts` (run state, in memory), `tools/post-propose.tool.ts`.
- `browser-agent.ts`: `post-writer` in `BROWSER_AGENTS`, tool list `browserTools + post_propose`; the replay sandbox mocks
  `post_propose`.
- Extension server: proxies `/api/post/{state,confirm,discard}`, keeping the bot's 4xx messages.
- Panel: `PostProposal.vue` card + `usePostProposal` (refresh after every reply, poll every 5 s while running, report
  the end in the chat).

## Remaining risk
A page can still make the agent *propose* a post with a misleading prompt; the user reads it before confirming, and the
prompt is shown as plain text. Run results list file names, not links (the generate-posts URL is internal to Docker).
