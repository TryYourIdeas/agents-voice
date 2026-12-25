# Generation MCP server

The server lets an agent make one item. It does not run a full pipeline.

## Before you start

1. Set `GENERATION_MCP_TOKEN` in the `.env` file of the repository root.
2. Set the provider keys in `generate-posts/.env` (refer to [`../../README.md`](../../README.md)).
3. Start the WhatsApp stack with `./start.sh`.

The address is `http://127.0.0.1:3120/mcp`. To change the port, set `GENERATION_MCP_PORT`.

## Connect Claude Code

Do this command. Replace `<token>` with the value of `GENERATION_MCP_TOKEN`.

```bash
claude mcp add --transport http generation http://127.0.0.1:3120/mcp --header "Authorization: Bearer <token>"
```

## Tools

| Tool | Input | Result |
|---|---|---|
| `write_article` | `brief` | `text`, `title`, `slug`, `description` |
| `write_social_post` | `article`, `link` | `text` |
| `write_tip` | `brief` | `text`, `title` |
| `generate_image` | `text`, `style` (optional: `serious` or `funny`) | image and image prompt files |
| `generate_video` | `text`, `duration` (optional: 2 to 10 seconds) | video and video prompt files |
| `generate_animation` | `article` | video, script and storyboard files |
| `publish_draft` | `kind`, `title`, `body`, `image_job_id`; for an article, optional `slug` and `description` | a draft on the site |
| `get_job` | `id`, `wait_seconds` (optional: 50 maximum) | status, progress, result, file links |

`publish_draft` makes drafts only.

## Jobs

Each generation tool returns a job id. Call `get_job` until the status is `done` or `failed`.
Jobs run one at a time. If the server stops, the jobs that did not end become `failed`.

The server keeps jobs in `generate-posts/jobs/`. It does not delete them. Delete old folders when you want to.

## Files

`get_job` gives a link for each file. To get a file, send the same token.

## Limits

- The web fetch of the writing model cannot read local or private addresses.
- Each generation uses a paid provider.
