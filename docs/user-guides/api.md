# API Reference

This describes the HTTP APIs exposed by the text-to-speech backend service, plus the Nuxt UI's proxy routes
that front them. A machine-readable OpenAPI 3.0 description of the backend service is in
[`api.yml`](./api.yml) (import it into Swagger UI, Postman, Insomnia, etc.).

Default ports (see [`config.md`](./config.md) for how to change them):

| Service | Base URL (default) |
|---|---|
| `text-to-speech` | `http://localhost:8000` |
| `ui` (Nuxt proxy) | `http://localhost:3000/api` |

All request/response bodies are JSON unless noted otherwise (audio uploads are
`multipart/form-data`; synthesized audio is returned as `audio/wav`).

---

## `text-to-speech` service (port 8000)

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
| `/api/stt` | `POST` | **Unavailable**: its Whisper and Qwen3-ASR backends were removed (2026-12-21). Speech-to-text is served by `lfm3-audio` (`POST /stt`, port 8010). |

### `POST /api/stt` engine selection

`/api/stt` additionally reads an `engine` query parameter to choose which STT backend handles the
request — it does **not** read this from the form body, so the multipart stream is proxied through
untouched:

```
POST /api/stt?engine=qwen
POST /api/stt?engine=whisper   # default if omitted
```

The rest of the request (the `multipart/form-data` body: `audio`, `language`, `task`,
`return_timestamps`) is identical to calling the target service's `/stt` directly.

## ai-extension server (`:4100`): forms and database

Both accept requests from the extension's origin only.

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

### `POST /api/chat/log`

`{ "threadId": "...", "userMessage": "Fill in", "reply": "..." }` → `204`. Records an exchange the panel
handled itself in the agent log.

## Bot internal API (`whatsap:4001`): browser side panel

Reachable only inside the Docker network; `ai-extension-server` calls it.

- `POST /api/browser/chat` `{ "threadId": "...", "message": "...", "loggedMessage": "..." }` → `{ "reply": "..." }`.
  `threadId` is letters, digits and `-`. `503` while the model is loading.
- `POST /api/browser/log` `{ "threadId": "...", "userMessage": "...", "reply": "..." }` → `204`.
