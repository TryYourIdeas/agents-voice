# API Reference

This describes the HTTP APIs exposed by the text-to-speech backend service, plus the Nuxt UI's proxy routes
that front them. A machine-readable OpenAPI 3.0 description of the backend service is in
[`api.yml`](./api.yml) (import it into Swagger UI, Postman, Insomnia, etc.).

Default ports (see [`config.md`](./config.md) for how to change them):

| Service | Base URL (default) |
|---|---|
| `text-to-speech` | `http://localhost:3300` |
| `ui` (Nuxt proxy) | `http://localhost:3000/api` |

All request/response bodies are JSON unless noted otherwise (audio uploads are
`multipart/form-data`; synthesized audio is returned as `audio/wav`).

---

## `text-to-speech` service (port 3300)

### `GET /health`

Readiness probe.

**Response `200`**
```json
{
  "status": "ok",
  "custom_model": "Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice",
  "base_model": "Qwen/Qwen3-TTS-12Hz-1.7B-Base",
  "device": "cuda:0",
  "dtype": "bfloat16",
  "cloned_voices": 2
}
```
`status` is `"loading"` until the model(s) finish initializing. `base_model` is `null` when
`QWEN_TTS_ENABLE_CLONE=false`.

### `GET /voices`

List available speakers.

**Response `200`**
```json
{
  "speakers": ["Aiden", "Dylan", "Eric", "Ono_Anna", "Ryan", "Serena", "Sohee", "Uncle_Fu", "Vivian"],
  "cloned": ["my-voice"],
  "languages": ["Auto", "Chinese", "English", "French", "German", "Italian", "Japanese", "Korean", "Portuguese", "Russian", "Spanish"],
  "clone_enabled": true
}
```

### `POST /tts`

Synthesize speech from text. Request body (JSON):

| Field | Type | Required | Notes |
|---|---|---|---|
| `text` | string | yes | 1–4000 characters. |
| `language` | string | no (default `"Auto"`) | Must be one of `GET /voices` → `languages`. |
| `speaker` | string | no (default `"Ryan"`) | A preset speaker name or a cloned `voice_id`. |
| `instruct` | string | no (default `""`) | Free-text style instruction; applies to preset speakers. |

**Response `200`** — `audio/wav` body, with header `X-Sample-Rate: <hz>`.

**Errors**
- `400` — unsupported `language`, or unknown `speaker`.
- `503` — required model not loaded yet.
- `500` — synthesis failed.

### `POST /voices/clone`

Create a new cloned voice from reference audio. `multipart/form-data`:

| Field | Type | Required | Notes |
|---|---|---|---|
| `audio` | file | yes | Reference speech, any `ffmpeg`-decodable format; needs ≥ ~0.5s. |
| `ref_text` | string | yes | Exact transcript of the reference audio. |
| `voice_id` | string | no | `[A-Za-z0-9][A-Za-z0-9_-]{0,63}`; auto-generated (`clone-xxxxxxxx`) if omitted. Cannot match a preset speaker name. |

**Response `200`**
```json
{ "voice_id": "my-voice", "ref_text": "Hello, this is my voice." }
```

**Errors**
- `400` — invalid/reserved `voice_id`, empty upload, or reference audio too short.
- `500` — clone prompt creation or persistence failed.
- `503` — voice cloning disabled (`QWEN_TTS_ENABLE_CLONE=false`) or clone model not loaded.

### `DELETE /voices/{voice_id}`

Remove a cloned voice (and its persisted files).

**Response `200`**
```json
{ "voice_id": "my-voice", "deleted": true }
```

**Errors**
- `400` — invalid `voice_id` format.
- `404` — no such cloned voice.

---

## UI proxy routes (Nuxt server, port 3000)

These are thin server-side proxies (`ui/server/api/*`) — same request/response shape as the backend
endpoints they forward to, just under `/api` on the UI's own origin so the browser never needs the
backend URLs directly.

| UI route | Method | Proxies to |
|---|---|---|
| `/api/tts` | `POST` | `text-to-speech` `POST /tts` |
| `/api/voices` | `GET` | `text-to-speech` `GET /voices` |
| `/api/voices/clone` | `POST` | `text-to-speech` `POST /voices/clone` |
| `/api/voices/{id}` | `DELETE` | `text-to-speech` `DELETE /voices/{id}` |
| `/api/stt` | `POST` | **Unavailable**: its Whisper and Qwen3-ASR backends were removed (2026-12-21). The bot uses `lfm3-audio` (`POST /stt`, port 3310) directly. |

### Routes for the WhatsApp pages

| UI route | Method | Function |
|---|---|---|
| `/api/devices` | `GET` | Lists the devices (from the bot) |
| `/api/devices/{name}/qr.png` | `GET` | QR code of a device |
| `/api/devices/{name}/reconnect` | `POST` | Connects a device again |
| `/api/new-device` | `POST` | Writes `new-devices/<name>.md` |
| `/api/logs/turns`, `/api/logs/turns/{id}`, `/api/logs/stats` | `GET` | Read-only agent log |
| `/api/logs/turns/{id}/sandbox` | `GET` | Sandbox state of a replay |
| `/api/model-configs` | `GET`, `POST` | Lists and adds model configurations |
| `/api/model-configs/{id}` | `PUT`, `DELETE` | Changes and deletes a configuration |
| `/api/replay` | `POST` | Starts a replay (to the bot) |

| `/api/share` | `GET` | Lists the queued messages (from the bot) |
| `/api/share/recipients/{device}` | `GET` | Lists the chats of a connected device |
| `/api/share/{device}/{id}/file` | `GET` | The file of a message |
| `/api/share/{device}/{id}/send` | `POST` | `{ "recipientIds": ["..."], "seen": 0 }` starts a send (`202`). `seen` is the number of deliveries that the page showed |
| `/api/share/{device}/{id}/discard` | `POST` | Removes a message that was not sent (`204`) |

The `/api/share` routes refuse (`403`) a `Host` that is not this computer, or an `Origin` of another site.

The web UI has no authentication. Compose publishes it only on `127.0.0.1`.

## ai-extension server (`:3200`)

The server accepts requests from the extension's origin only.

### `POST /api/chat`

`{ "threadId": "...", "message": "...", "context": { "type": "selection" | "page", "text": "...", "url": "..." } }`
→ `{ "reply": "..." }`. `context` is optional.

### `POST /api/post/state`, `/api/post/confirm`, `/api/post/discard`

All take `threadId`. `confirm` and `discard` also take `proposalId`, and `confirm` takes an optional `publish`.

### `POST /api/knowledge`

`{ "text": "<markdown>" }` → `{ "path": "contact-details.md", "description": "..." }`

### `POST /api/forms/analyze`

```json
{ "url": "...", "title": "...", "html": "<form>...</form>",
  "fields": [{ "id": "f1", "kind": "text", "label": "E-mail", "format": "email" }] }
```

`kind` is `text`, `select`, `radio` or `checkbox`; `select` fields carry `options`. Response:

```json
{ "questions": [{ "question": "E-mail", "kind": "text", "fieldIds": ["f1"], "options": [],
                  "answer": ["ana@example.com"], "source": "contact-details.md" }],
  "truncated": false }
```

`answer` is `null` when the database does not hold it.

### `POST /api/forms/draft`

A draft for one field that the user selected. The server keeps no state.

```json
{ "url": "...", "title": "...", "html": "<form>...</form>", "selectedId": "f2",
  "fields": [{ "id": "f2", "kind": "text", "label": "Why us?", "value": "...", "maxLength": 300 }],
  "context": { "type": "page", "text": "...", "url": "..." },
  "previousDraft": "...", "instructions": ["shorter"], "threadId": "..." }
```

`fields` holds the selected field and the fields that answer the same question. `context`, `previousDraft`,
`instructions` and `threadId` are optional. Response:

```json
{ "question": "Why us?", "kind": "text", "fieldIds": ["f2"], "options": [],
  "draft": ["..."], "missing": [], "sources": ["work.md", "job description"], "tooLong": false }
```

`draft` is `null` when a necessary fact is not available. `tooLong` is `true` when the draft is longer than
`maxLength` after one more try.

### `POST /api/chat/log`

`{ "threadId": "...", "userMessage": "Fill in", "reply": "..." }` → `204`. Records an exchange the panel
handled itself in the agent log.

## Bot internal API (`whatsap:3401`): outbox

The web UI calls these routes. Each call needs the header `x-outbox-token` with the value of `OUTBOX_UI_TOKEN`.

| Route | Method | Result |
|---|---|---|
| `/api/outbox` | `GET` | Messages, each with `status`: `pending`, `sending`, `sent` or `partly_failed` |
| `/api/outbox/recipients/{device}` | `GET` | `[{ "id", "name", "isGroup" }]` |
| `/api/outbox/{device}/{id}/file` | `GET` | The file |
| `/api/outbox/{device}/{id}/send` | `POST` | `{ "recipientIds", "seen" }` → `202` |
| `/api/outbox/{device}/{id}/discard` | `POST` | `204` |

Errors are `{ "error": "..." }`: `400` bad body, `401` wrong token, `404` not found, `409` refused (for example, the
device is not connected), `503` no token or no S3.

### Job watches

| Method and path | Request | Response |
|---|---|---|
| `GET /api/jobs/watches` | none | `{watches: [{id, url, title, itemSelector, titleSelector, linkSelector, due, failures}]}` |
| `POST /api/jobs/watches` | `{url, title, html, baseUrl?}` | `{watch: {id, url, title}, jobs}`; 422 `{error}` if no recipe works |
| `DELETE /api/jobs/watches/:id` | none | 204 |
| `POST /api/jobs/watches/:id/check` | `{html, baseUrl?}` or `{error}` | `{found, added}`; 404 if there is no such watch |

A job has `title`, `url`, `identity` and, if the list shows them, `publishDate`, `salaryRange` and `jobType`
(`remote`, `on-site` or `mixed`). The check route answers before the server sends the announcements. The body limit of
these routes is 5 MB.

## Bot internal API (`whatsap:3401`): job announcements

`ai-extension-server` calls these routes with the header `x-jobs-token`. The recipients come from the settings only.

| Method and path | Request | Response |
|---|---|---|
| `POST /api/jobs/email` | `{kind: "new-jobs", page, jobs}` or `{kind: "warning", page, reason}` | `{sent: true}` |
| `POST /api/jobs/post` | `{job}` | `{result: "posted"}` or `{result: "unconfirmed"}` |

Errors: 400 for a bad body or a link that is not `http` or `https`, 401 for a wrong token, 409 if the device is not
connected or the chat is not found, 503 if a setting is missing.

## Bot internal API (`whatsap:3401`): browser side panel

Reachable only inside the Docker network; `ai-extension-server` calls it.

- `POST /api/browser/chat` `{ "threadId": "...", "message": "...", "loggedMessage": "..." }` → `{ "reply": "..." }`.
  `threadId` is letters, digits and `-`. `503` while the model is loading.
- `POST /api/browser/log` `{ "threadId": "...", "userMessage": "...", "reply": "..." }` → `204`.
- `POST /api/browser/post/{state,confirm,discard}`: the post proposal of one side-panel conversation.
