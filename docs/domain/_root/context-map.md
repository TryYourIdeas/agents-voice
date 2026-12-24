# Context map

Status: **UNVALIDATED**. For the whatsap-agent contexts in detail see `whatsap-agent/docs/domain/context-map.md`.

```mermaid
flowchart LR
  subgraph GP[generate-posts]
    QUEUE[Prompt Queue]
    CONTENT[Content Production]
    VISUAL[Visual Selection]
    ANIM[Animated Video Production]
    PUB[Publication]
  end
  subgraph WA[whatsap-agent]
    CONV[Conversation]
    CAT[Agent Catalogue]
    SCHED[Scheduled Tasks]
    MAIL[Outbound Mail Approval]
    MEM[Memory & Compaction]
    SUP[Supporting: Devices, Practice Library, Observability, Browser Channel]
  end
  subgraph EXT[External / generic]
    DASH[(Alibaba Model Studio: chat, image, video, speech)]
    S3[(AWS S3)]
    SITE[(tryyourideas.com admin API)]
    WAWEB[(WhatsApp Web)]
    LLM[(Anthropic / llama-server)]
    VOICE[(STT / TTS)]
    YAHOO[(Yahoo IMAP/SMTP)]
  end

  QUEUE -- "raw prompt" --> CONTENT
  CONTENT -- "finished post/tip" --> VISUAL
  CONTENT -- "post" --> ANIM
  VISUAL -- "featured image" --> PUB
  CONTENT -- "title, slug, body" --> PUB
  CONTENT -. "ACL" .-> DASH
  VISUAL -. "ACL" .-> DASH
  ANIM -. "ACL" .-> DASH
  PUB -. "ACL" .-> S3
  PUB -. "ACL (bearer admin key)" .-> SITE

  CAT -- "post-writer: post_generate (HTTP API, bearer token)" --> QUEUE
  BROW[Browser Channel: Chrome side panel] -- "propose only; user Confirm starts the run" --> QUEUE
  CONV --> CAT
  SCHED --> CAT
  CAT --> MEM
  MAIL -. "ACL" .-> YAHOO
  CONV -. "ACL" .-> WAWEB
  CONV -. "ACL" .-> VOICE
  CAT -. "ACL" .-> LLM
```

## Relationships

| Upstream → Downstream | Pattern | Notes |
|---|---|---|
| Prompt Queue → Content Production | Customer/supplier | The queue hands over one raw prompt at a time; a prompt left `in-progress` is retried first. |
| Content Production → Visual Selection | Customer/supplier | Visual Selection reads the *raw* prompt to pick skills, and the *finished* post to write image prompts. |
| Content Production → Animated Video Production | Customer/supplier | The animation consumes the finished post; the post steps are copied (`post-common.js`), see backlog. |
| Content Production, Visual Selection → Publication | Customer/supplier | Publication receives a finished article/tip plus the chosen image; it only ever creates a **draft**. |
| generate-posts → Alibaba Model Studio / S3 / tryyourideas.com | Anti-corruption layer | Provider paths, task ids and response shapes stay inside `image.js`, `video.js`, `s3.js` and the publish functions. |
| whatsap-agent (Agent Catalogue, `post-writer`) → generate-posts (Prompt Queue) | Customer/supplier via **published language** | `POST /api/v1/runs` then poll `GET /api/v1/runs/current`; run types `post-image` and `post-animation`; `animated: true` selects the animation and is never published. Bearer token `GENERATE_POSTS_API_TOKEN`. The bot refuses to queue while other prompts are pending. No shared code. |
| Browser Channel → generate-posts | **Human-gated** | The side panel's `post-writer` can only *propose* a post (`post_propose`); the user's Confirm in the panel starts the run through the same API. See `whatsap-agent/docs/domain/model.md` §4b. |

## Boundary notes

- **"Skill" means two unrelated things.** In generate-posts a skill is a `SKILL.md` with a `role`/`category` the
  pipeline looks up (`skills.js`). In whatsap-agent a skill is a progressive-disclosure pack loaded by the agent.
  Same file shape, different contexts — never share the type.
- **"Post" is not a WhatsApp message.** In generate-posts a post is an article for the site; in whatsap-agent
  "post queue" tools concern something else. Keep the vocabularies apart.
- **The site's admin API is another bounded context** (project `home`, outside this repo). Its `news` and `tips`
  vocabulary is consumed through Publication only.
