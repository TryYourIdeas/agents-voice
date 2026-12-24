# Generation services and MCP server

Status: draft for approval.

## Intent

Agents can ask for one item (an article, an image, an animation) without a run of a full pipeline. The agents are
the WhatsApp bot and external MCP clients, for example Claude Code.

## Goals, non-goals, anti-goals

- Goal: each generation is one module with one MCP tool.
- Goal: each step exists one time. The current pipelines use the same modules.
- Non-goal: new kinds of content, or changes to the `generate-posts` UI and `/api/v1`.
- Anti-goal: an agent can publish a live article. Only drafts are possible.

## Approaches

| Approach | Trade-off | Result |
|---|---|---|
| One MCP server, one module for each generation | Least to operate. The services scale together. | **Selected** |
| One container for each generation | Independent operation, but about five more services and ports | Rejected |
| MCP wrapper on the current `/api/v1` | Quick, but only full pipelines and no extraction | Rejected |

## Design

### Modules (`generate-posts/generation/`, TypeScript)

`llm` (chat, retries, `fetch_url`), `article`, `social-post`, `tip`, `image`, `video`, `animation` (uses
`video-engine/`), `publish`. They replace the copies in `post-with-image.js`, `tips-with-image.js`,
`post-with-video.js` and `post-common.js`. The command-line scripts keep their names, arguments, output files and
log lines, because the UI reads the log lines to show progress.

### Tools (`generate-posts/mcp/`)

| Tool | Input | Output |
|---|---|---|
| `write_article` | brief | article, title, slug, description |
| `write_social_post` | article, link | text of 500 words maximum, then the link |
| `write_tip` | brief | tip, title |
| `generate_image` | text, optional style (`serious`, `funny`) | image, image prompt |
| `generate_video` | text, optional duration (2 to 10 s) | video, video prompt |
| `generate_animation` | article | animation, script, storyboard |
| `publish_draft` | kind (`article`, `tip`), title, body, image job id | draft id or slug |
| `get_job` | job id, optional wait time | status, progress, results |

### Jobs

Each generation tool starts a **generation job** and returns its id immediately. MCP clients stop a request that
takes minutes. Jobs run one at a time, in sequence. A job keeps its state and files in
`generate-posts/jobs/<id>/`. A job that was running when the server stopped becomes `failed`.

`get_job` returns text results in the answer and a link for each file. The server gives the files at
`GET /files/<job id>/<name>`.

### Server and security

- New Compose service `generation-mcp`, from the `generate-posts` image.
- Streamable HTTP. Port `GENERATION_MCP_PORT`, default 3120, open on this computer only.
- A bearer token, `GENERATION_MCP_TOKEN`, is necessary for MCP and file requests.
- Protection against DNS rebinding.
- `fetch_url` refuses private and loopback addresses. Without this, a brief from an agent could read services on
  the Compose network, for example the internal API of the bot.
- No tool accepts a file path. `publish_draft` takes an image only from a job.

### WhatsApp bot

The bot connects as an MCP client. The new tools go to the `post-writer` agent only. The browser profile does not
get them, because a generation from the side panel needs **Confirm**.

**Open decision:** whether `post_generate` stays. Proposal: it stays for full posts, with its progress messages and
the Confirm flow. The new tools are for single items.

## Order of work

1. Extract the modules. The current tests pass without changes to what they check.
2. Add the MCP server, the jobs and the Compose service.
3. Connect the bot.

## Tests

Unit tests for each module, the job states, the `fetch_url` address rules and the publish rules. A test with a real
MCP client against the server, with false providers. A real generation costs money: run one only with approval.

## Domain model

Bounded context: `generate-posts`. New terms: **Generation**, **Generation job**. New aggregate: `GenerationJob`.
The invariant "publication makes drafts only" does not change.
