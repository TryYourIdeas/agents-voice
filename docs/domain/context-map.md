# Context map

Status: **UNVALIDATED**. Contexts follow the code's own seams (directories, ADRs, separate processes).

```mermaid
flowchart LR
  subgraph core[Core]
    CONV[Conversation]
    CAT[Agent Catalogue]
    SCHED[Scheduled Tasks]
    MAIL[Outbound Mail Approval]
    SHARE[Outbound Sharing]
    MEM[Memory & Compaction]
  end
  subgraph supporting[Supporting]
    DEV[Device Management]
    STORY[Practice Library]
    OBS[Run Observability & Replay]
    BROW[Browser Channel]
    JOBS["Job Watch (PLANNED)"]
  end
  subgraph GP[generate-posts]
    QUEUE[Prompt Queue]
    CONTENT[Content Production]
    VISUAL[Visual Selection]
    ANIM[Animated Video Production]
    PUB[Publication]
  end
  subgraph generic[Generic / external]
    DASH[(Alibaba Model Studio: chat, image, video, speech)]
    SITE[(tryyourideas.com admin API)]
    WA[(WhatsApp Web)]
    LLM[(LLM: Anthropic / llama-server)]
    VOICE[(Voice: STT / TTS)]
    YAHOO[(Yahoo IMAP/SMTP)]
    SEARCH[(Tavily)]
    FILES[(File storage: local disk / Amazon S3)]
  end

  DEV -- "customer/supplier: connected device, chat events" --> CONV
  CONV -- "story commands" --> STORY
  CAT -- "grades and built stories" --> STORY
  WA -. "ACL (whatsapp-web.js)" .-> DEV
  CONV -- "published language: AgentName, Thread" --> CAT
  CONV -- "after-reply hook" --> MEM
  CAT -- "reads" --> MEM
  CAT -- "queue_message" --> SHARE
  SHARE -- "user confirms in web UI, delivery" --> DEV
  SHARE -- "outbound messages" --> FILES
  SCHED -- "invokes agent, delivers to chat" --> CAT
  SCHED -- "delivery via device client" --> DEV
  MAIL -- "queues draft; human yes sends" --> CONV
  MAIL -. "ACL (imapflow/nodemailer)" .-> YAHOO
  CAT -. "ACL" .-> LLM
  CAT -. "ACL" .-> SEARCH
  CONV -. "ACL (ffmpeg, /stt, /tts)" .-> VOICE
  OBS -- "conformist: records turns/events" --> CAT
  OBS -- "replays with mock tools" --> CAT
  BROW -- "customer: restricted profile" --> CAT
  BROW -. "PLANNED: page HTML" .-> JOBS
  JOBS -. "PLANNED: announcement" .-> DEV
  JOBS -. "PLANNED: announcement e-mail" .-> YAHOO
  BROW -- "user-confirmed post proposal" --> QUEUE
  BROW -- "writes same agent log" --> OBS
  CONV -. "file tools, via Storage" .-> FILES
  STORY -. "PLANNED: saved pieces" .-> FILES
  BROW -. "PLANNED: knowledge notes" .-> FILES
  QUEUE -. "PLANNED: queue and results" .-> FILES
  CAT -- "post-writer: HTTP API, bearer token" --> QUEUE
  CAT -. "post-writer: MCP tools, bearer token" .-> CONTENT
  QUEUE -- "raw prompt" --> CONTENT
  CONTENT -- "finished post/tip" --> VISUAL
  CONTENT -- "post" --> ANIM
  VISUAL -- "featured image" --> PUB
  CONTENT -- "title, slug, body" --> PUB
  CONTENT -. "ACL" .-> DASH
  VISUAL -. "ACL" .-> DASH
  ANIM -. "ACL" .-> DASH
  PUB -. "ACL (S3)" .-> FILES
  PUB -. "ACL (bearer admin key)" .-> SITE
```

## Relationships

| Upstream → Downstream | Pattern | Notes |
|---|---|---|
| Device Management → Conversation | Customer/supplier | A device supplies the live client and chat events; paused devices are not booted. |
| WhatsApp Web → Device Management | Anti-corruption layer | `whatsapp-web.js` breaks when WhatsApp Web changes (see `docs/learnings/whatsapp-web-js.md`); its vocabulary (`rawData`, `quotedStanzaID`, `@g.us`) must stay inside `bot.ts` and `lib/whatsapp-client.ts`, `lib/message-owners.ts`. |
| Conversation → Agent Catalogue | Published language | `AgentName`, thread id scheme, `AgentOverrides`. |
| Conversation, Agent Catalogue → Practice Library | Customer/supplier | Commands are matched in code; a coach grade or a builder save records a story or pitch. |
| Agent Catalogue → Outbound Sharing | Customer/supplier | `queue_message` only queues; the web UI sends through Device Management. |
| Scheduled Tasks → Agent Catalogue | Customer/supplier | A task runs an agent in an isolated one-off thread (`scheduled:<task>:<ts>`). |
| Mail Approval ↔ Conversation | Partnership | The agent queues; `bot.ts` matches the human's `yes`. |
| Observability → Catalogue | Conformist | The log mirrors agent/turn vocabulary and does not shape it. |
| Browser Channel → generate-posts | Customer/supplier, **human-gated** | The `post-writer` agent may only *propose*; the user's Confirm in the panel starts `POST /api/v1/runs` (published language: `post-image` / `post-animation`). Spec `2026-12-21-browser-post-proposal-design.md`. |
| Browser Channel → Catalogue | Customer/supplier | Uses a restricted profile of the same agent; the extension server owns form filling (ADR `2026-12-14-extension-form-filling`) and the shared log (ADR `2026-12-14-shared-agent-log`). |
| Browser Channel → Job Watch | Customer/supplier | PLANNED (spec: 2026-12-29-recent-jobs-watch-design.md). The extension opens the watched page and sends its HTML. The extension server owns the watch. |
| Job Watch → Device Management, Yahoo | Customer/supplier, **fixed recipients** | PLANNED (spec: 2026-12-29-recent-jobs-watch-design.md). The bot's internal API sends the announcement, with a token. No agent takes part. |
| Conversation tools, Practice Library, Browser Channel, generate-posts → File storage | Anti-corruption layer | `lib/storage` hides S3 vocabulary (bucket, key, ETag). Today only the bot's file tools use it; the other three are `PLANNED`. |
| Prompt Queue → Content Production | Customer/supplier | The queue hands over one raw prompt at a time; a prompt left `in-progress` is retried first. |
| Content Production → Visual Selection | Customer/supplier | Visual Selection reads the *raw* prompt to pick skills, and the *finished* post to write image prompts. |
| Content Production → Animated Video Production | Customer/supplier | The animation consumes the finished post; the post steps are copied (`post-common.js`), see backlog. |
| Content Production, Visual Selection → Publication | Customer/supplier | Publication receives a finished article/tip plus the chosen image; it only ever creates a **draft**. |
| generate-posts → Alibaba Model Studio / S3 / tryyourideas.com | Anti-corruption layer | Provider paths, task ids and response shapes stay inside `image.js`, `video.js`, `s3.js` and the publish functions. |
| Agent Catalogue (`post-writer`) → Prompt Queue | Customer/supplier via **published language** | `POST /api/v1/runs` then poll `GET /api/v1/runs/current`; run types `post-image` and `post-animation`; `animated: true` selects the animation and is never published. Bearer token `GENERATE_POSTS_API_TOKEN`. The bot refuses to queue while other prompts are pending. No shared code. |
| MCP clients (the bot, external agents) → generate-posts | Customer/supplier, **published language** (MCP tools) | One tool for each generation, bearer token. The browser profile does not get these tools. |

## Boundary notes

- **`Device` appears in three contexts with different meanings:** Device Management (account + connection state),
  Conversation (the scope of a thread and of reply routing), Scheduled Tasks (the folder owning tasks). Each keeps
  only the `DeviceName` value object; none should import the others' device types.
- **Everything is partitioned by device** on disk (`devices/<d>/…`): tasks, memory, message owners, logs, session.
  This is the multi-tenancy boundary (spec `2026-09-08-multi-device-support-design.md`).
- **Shared kernel (deliberately small):** `lib/langchain-agent-kit` (frontmatter, skill middleware, agent log).
  Keep it free of project vocabulary.
- **"Post" is not a WhatsApp message.** In generate-posts, a post is an article for the site.
- **The admin API of the site is a different bounded context** (project `home`, outside this repository). Only
  Publication uses its `news` and `tips` words.
