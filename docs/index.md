# Documentation index

## User guides

- [user-guides/manual.md](user-guides/manual.md) — how to use the web UI, the bot and the Chrome extension
- [user-guides/config.md](user-guides/config.md) — the two stacks, environment variables, ports and volumes
- [user-guides/features.md](user-guides/features.md) — what each part can do
- [user-guides/api.md](user-guides/api.md) — HTTP endpoints
- [user-guides/api.yml](user-guides/api.yml) — OpenAPI description of the text-to-speech service and the outbox routes of the web UI
- [user-guides/troubleshooting.md](user-guides/troubleshooting.md) — Docker and GPU failures

## Sub-projects

- [../generate-posts/docs/index.md](../generate-posts/docs/index.md) — post, image and video pipeline

## Domain and architecture

- [domain/README.md](domain/README.md) — domain model (DDD) and subdomains
- [domain/glossary.md](domain/glossary.md) — ubiquitous language
- [domain/context-map.md](domain/context-map.md) — bounded contexts and their relations
- [domain/model.md](domain/model.md) — aggregates and invariants
- [domain/generate-posts.md](domain/generate-posts.md) — domain model of the post pipeline
- [domain/open-questions.md](domain/open-questions.md) — assumptions and model gaps
- [architecture/adrs/2026-09-19-ai-extension-independent-agent-copy.md](architecture/adrs/2026-09-19-ai-extension-independent-agent-copy.md) — old decision: a separate agent for the extension
- [architecture/adrs/2026-11-24-log-replay-sandbox.md](architecture/adrs/2026-11-24-log-replay-sandbox.md) — decision: replay logged turns in a sandbox of mock tools
- [architecture/adrs/2026-12-14-conversation-compaction.md](architecture/adrs/2026-12-14-conversation-compaction.md) — decision: change long conversations into notes
- [architecture/adrs/2026-12-14-extension-form-filling.md](architecture/adrs/2026-12-14-extension-form-filling.md) — decision: the server, not the agent's tools, manages the form database
- [architecture/adrs/2026-12-14-extension-uses-whatsap-agent.md](architecture/adrs/2026-12-14-extension-uses-whatsap-agent.md) — decision: the side panel uses the WhatsApp agent
- [architecture/adrs/2026-12-14-shared-agent-log.md](architecture/adrs/2026-12-14-shared-agent-log.md) — decision: the extension writes the same agent log as the bot

## Specifications and plans

- [superpowers/specs/](superpowers/specs/) — design specifications (records of their date)
- [superpowers/plans/](superpowers/plans/) — implementation plans (records of their date)

## Operation and history

- [backlog.md](backlog.md) — work that is not done
- [changes.md](changes.md) — change history
- [learnings/whatsapp-web-js.md](learnings/whatsapp-web-js.md) — diagnosis of whatsapp-web.js failures
