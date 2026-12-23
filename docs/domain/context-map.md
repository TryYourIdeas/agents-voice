# Context map

Status: **UNVALIDATED**. Contexts follow the code's own seams (directories, ADRs, separate processes).

```mermaid
flowchart LR
  subgraph core[Core]
    CONV[Conversation]
    CAT[Agent Catalogue]
    SCHED[Scheduled Tasks]
    MAIL[Outbound Mail Approval]
    MEM[Memory & Compaction]
  end
  subgraph supporting[Supporting]
    DEV[Device Management]
    STORY[Practice Library]
    OBS[Run Observability & Replay]
    BROW[Browser Channel]
  end
  subgraph generic[Generic / external]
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
  BROW -- "user-confirmed post proposal" --> GEN[(generate-posts API)]
  BROW -- "writes same agent log" --> OBS
  CONV -. "file tools, via Storage" .-> FILES
  STORY -. "PLANNED: saved pieces" .-> FILES
  BROW -. "PLANNED: knowledge notes" .-> FILES
  GEN -. "PLANNED: queue and results" .-> FILES
```

## Relationships

| Upstream → Downstream | Pattern | Notes |
|---|---|---|
| Device Management → Conversation | Customer/supplier | A device supplies the live client and chat events; paused devices are not booted. |
| WhatsApp Web → Device Management | Anti-corruption layer | `whatsapp-web.js` breaks when WhatsApp Web changes (see `docs/learnings/whatsapp-web-js.md`); its vocabulary (`rawData`, `quotedStanzaID`, `@g.us`) must stay inside `bot.ts` and `lib/whatsapp-client.ts`, `lib/message-owners.ts`. |
| Conversation → Agent Catalogue | Published language | `AgentName`, thread id scheme, `AgentOverrides`. |
| Conversation, Agent Catalogue → Practice Library | Customer/supplier | Commands are matched in code; a coach grade or a builder save records a story or pitch. |
| Scheduled Tasks → Agent Catalogue | Customer/supplier | A task runs an agent in an isolated one-off thread (`scheduled:<task>:<ts>`). |
| Mail Approval ↔ Conversation | Partnership | The agent queues; `bot.ts` matches the human's `yes`. |
| Observability → Catalogue | Conformist | The log mirrors agent/turn vocabulary and does not shape it. |
| Browser Channel → generate-posts | Customer/supplier, **human-gated** | The `post-writer` agent may only *propose*; the user's Confirm in the panel starts `POST /api/v1/runs` (published language: `post-image` / `post-animation`). Spec `2026-12-21-browser-post-proposal-design.md`. |
| Browser Channel → Catalogue | Customer/supplier | Uses a restricted profile of the same agent; the extension server owns form filling (ADR `2026-12-14-extension-form-filling`) and the shared log (ADR `2026-12-14-shared-agent-log`). |
| Conversation tools, Practice Library, Browser Channel, generate-posts → File storage | Anti-corruption layer | `lib/storage` hides S3 vocabulary (bucket, key, ETag). Today only the bot's file tools use it; the other three are `PLANNED`. |

## Boundary notes

- **`Device` appears in three contexts with different meanings:** Device Management (account + connection state),
  Conversation (the scope of a thread and of reply routing), Scheduled Tasks (the folder owning tasks). Each keeps
  only the `DeviceName` value object; none should import the others' device types.
- **Everything is partitioned by device** on disk (`devices/<d>/…`): tasks, memory, message owners, logs, session.
  This is the multi-tenancy boundary (spec `2026-09-08-multi-device-support-design.md`).
- **Shared kernel (deliberately small):** `lib/langchain-agent-kit` (frontmatter, skill middleware, agent log).
  Keep it free of project vocabulary.
