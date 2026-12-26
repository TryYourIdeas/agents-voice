# Send a message to multiple channels — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An agent queues a message with an optional file; the user sends it to selected chats from the web UI, and can send shared files again.

**Architecture:** The `whatsap` bot owns an outbox in S3 (one folder per message) and is the only sender. It exposes the outbox on its internal API, protected by a token. The Nuxt `ui` proxies that API and has one page, `/share`.

**Tech Stack:** TypeScript (Node 26, no build in `whatsap/`), `@jlabrada/storage`, `whatsapp-web.js`, LangChain `tool()` + Zod, Nuxt 3, Vitest, Testing Library, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-25-share-to-multiple-channels-design.md` (read it with this plan).

## Global Constraints

- Branch `feat/share-multiple-channels`, from `docs/share-to-multiple-channels-spec`. Never commit on `main`. Commit after each task; push at the end.
- `OUTBOX_DIR` default `/s3/outbox`; `OUTBOX_SEND_INTERVAL_MS` default `3000`; `UI_BIND_ADDRESS` default `127.0.0.1`; `OUTBOX_UI_TOKEN` has no default.
- Maximum file size 64 MB (`64 * 1024 * 1024`).
- Terms: `OutboundMessage`, pending message, `Recipient`, `Delivery`, shared file (`docs/domain/glossary.md`).
- New ports: none. UI copy of the menu entry: `Send message to multiple channels`.
- Read `whatsap/CLAUDE.md` before the bot tasks. Tests: `pnpm test` in `whatsap/`, `npm test` in `ui/`.
- Documentation in ASD-STE100.

## Review Focus

1. A queued text that starts with `@ai` or `!ping`, or the echo of a sent message: the bot must not answer itself (Tasks 1, 3).
2. A file path or link outside the allowed sources (`../`, another device, another host): refused, nothing stored (Task 2).
3. Two clicks on **Send**, or two tabs: one send only (Task 3).
4. A restart or a lost WhatsApp connection during a send: no automatic resend; recipients show `not_sent` or `failed` (Task 3).
5. A file name with spaces, accents or `/`, or a file without an extension: stored under a safe name, sent with a correct type (Task 1).

---

### Task 1: Outbox (rules and storage)

**Files:** Create `whatsap/lib/outbox.ts`, `whatsap/lib/outbox.test.ts`.

**Interfaces — Produces:**

```ts
export type DeliveryResult = "not_sent" | "sent" | "failed";
export interface Delivery { recipientId: string; recipientName: string; result: DeliveryResult; at?: string; error?: string }
export interface OutboundFile { name: string; mimeType: string; size: number }
export interface OutboundMessage { id: string; device: string; queuedAt: string; queuedFrom: string; text?: string; file?: OutboundFile; deliveries: Delivery[] }
export type MessageStatus = "pending" | "sent" | "partly_failed";
export function statusOf(m: OutboundMessage): MessageStatus;
export class OutboxRefusal extends Error {}
export function createOutbox(storage: Storage, dir: string, now?: () => Date): Outbox;
export interface Outbox {
    queue(input: { device: string; queuedFrom: string; text?: string; file?: { name: string; data: Uint8Array } }): Promise<OutboundMessage>;
    list(): Promise<OutboundMessage[]>;                       // newest first, all devices
    get(device: string, id: string): Promise<OutboundMessage | undefined>;
    loadFile(m: OutboundMessage): Promise<Uint8Array>;
    save(m: OutboundMessage): Promise<void>;
    discard(device: string, id: string): Promise<void>;       // OutboxRefusal if any delivery is "sent"
}
```

Layout: `<dir>/<device>/<id>/message.json` and `<dir>/<device>/<id>/<file name>`. `id` is `randomUUID()`. `status`: no deliveries → `pending`; the latest delivery of each recipient is `sent` → `sent`; otherwise `partly_failed`. `deliveries` is append-only history.

- [ ] **Step 1: Write failing tests** (storage: `createStorage({ local: createLocalDriver(tmpDir) })`, `dir = "outbox"`):

```ts
it("keeps a copy of the file and its metadata", async () => {
    const m = await outbox.queue({ device: "primary", queuedFrom: "Family", file: { name: "a/Ñandú video.mp4", data } });
    expect(m.file).toEqual({ name: "Ñandú video.mp4", mimeType: "video/mp4", size: data.length });
    expect(await outbox.loadFile(m)).toEqual(data);
});
it("uses application/octet-stream for an unknown type", ...);             // name "notes" -> that mimeType
it("renames a file called message.json", ...);                            // stored name "file-message.json"
it.each(["@ai hello", "  @AI x", "!ping"])("refuses the text %s", ...);   // rejects OutboxRefusal, list() is []
it("refuses a message with no text and no file", ...);
it("refuses a file larger than 64 MB", ...);
it("lists newest first and skips a folder with a broken message.json", ...);
it("derives the status from the latest delivery of each recipient", ...);  // failed then sent => "sent"
it("discards a never-sent message with its file", ...);
it("refuses to discard a message that was sent to someone", ...);
it("returns undefined for an id or device with path characters", ...);     // get("..", "x"), get("primary", "../y")
```

- [ ] **Step 2:** `pnpm test lib/outbox` → FAIL (module not found).
- [ ] **Step 3:** Implement. Take `path.posix.basename` of the file name; MIME type from a small extension map (png, jpg, jpeg, gif, webp, mp4, mov, webm, mp3, ogg, pdf, txt, md, zip, docx, xlsx, pptx). Validate `device` with `^[a-z0-9][a-z0-9-]{0,63}$` and `id` as a UUID.
- [ ] **Step 4:** `pnpm test lib/outbox` → PASS.
- [ ] **Step 5:** `git commit -m "feat: outbox for messages to share"`

### Task 2: Tool `queue_message`

**Files:** Create `whatsap/lib/outbox-source.ts`, `whatsap/tools/queue-message.tool.ts`, and a test for each. Modify `whatsap/shared.ts`, `whatsap/browser-agent.ts` (`BROWSER_TOOL_NAMES`), `whatsap/agents/post-writer/agent.md` (`allowed-tools`), `whatsap/tools/replay/index.ts`, `whatsap/prompts/executer-system.md`.

**Interfaces — Consumes:** `createOutbox`, `OutboxRefusal` (Task 1), `deviceStorage(config, path)`, `resolveThreadChat`.
**Produces:**

```ts
export function loadSource(config: unknown, file: string, env?: NodeJS.ProcessEnv, fetcher?: typeof fetch): Promise<{ name: string; data: Uint8Array }>;
export function outboxFromEnv(env?: NodeJS.ProcessEnv): Outbox;   // OUTBOX_DIR, storageFromEnv(env, ".")
export function originOf(threadId: string): Promise<string> | string; // "scheduled task" | "side panel" | chat name | chat id
export const queueMessageTool;   // name "queue_message", schema { text?: string, file?: string }
```

Sources: (a) a device path, read only through `deviceStorage` (never `devices/<d>/session/`); (b) an `http(s)` link whose origin equals the origin of `GENERATION_MCP_URL` and whose path starts with `/files/`, fetched with `Authorization: Bearer ${GENERATION_MCP_TOKEN}` and `redirect: "error"`. Side panel: chat part of the thread id starts with `browser-`.

- [ ] **Step 1: Failing tests:**

```ts
it("reads a file of the device", ...);
it.each(["../other/x.png", "/etc/passwd", "session/whatsapp/Cookies", "https://evil.example/files/a/b.png"])("refuses %s", ...); // fetcher not called
it("gets a generation job file with the token", ...);   // headers.Authorization === "Bearer t"
it("refuses a file larger than 64 MB before it loads it", ...);   // stat or content-length
it("queues and tells the user to send from the web UI", ...);     // result matches /web UI/
it("says that S3 is not configured", ...);                        // NotConfigured -> readable string, no throw
it("returns the refusal text instead of throwing", ...);
it("is offered to the side panel", () => expect(browserToolsOf("math-coach").map(t => t.name)).toContain("queue_message"));
```

- [ ] **Step 2:** run → FAIL. **Step 3:** implement and register. The prompt line: use `queue_message` when the user asks to queue, share or forward something to other chats; never say that it was sent. The replay mock records nothing and returns the same success text.
- [ ] **Step 4:** `pnpm test` → all PASS. **Step 5:** `git commit -m "feat: queue_message tool"`

### Task 3: Delivery and recipients

**Files:** Create `whatsap/lib/outbox-delivery.ts`, `whatsap/lib/chat-list.ts`, tests.

**Interfaces — Produces:**

```ts
export interface Recipient { id: string; name: string; isGroup: boolean }
export function listRecipients(client: any): Promise<Recipient[]>;   // chat store; no newsletters, no status@broadcast; sorted by name
export function createDelivery(deps: { outbox: Outbox; clientOf: (device: string) => any | undefined;
    recipientsOf?: (client: any) => Promise<Recipient[]>; pause?: (ms: number) => Promise<void>; intervalMs?: number }): {
    send(device: string, id: string, recipientIds: string[]): Promise<{ done: Promise<void> }>;  // OutboxRefusal before it starts
    isSending(device: string, id: string): boolean;
};
```

`listRecipients` reads `window.require('WAWebCollections').Chat.getModelsArray()` as `bot.ts` does for "list channels" (not `client.getChats()`).

`send`: refuse when the message is unknown, the device is not connected, the list is empty, an id is not in `recipientsOf`, or a send of this message runs (take that lock before the first `await`). Append one `not_sent` delivery for each recipient and save; then send one at a time with a pause between them, and save after each. For each send call `beginBotSend(chatId)` and pass the sent message to the returned function. File: `new MessageMedia(mimeType, base64, name)` with `{ caption: text }`; on an error for `video/*` or `image/gif`, send again with `sendMediaAsDocument: true`. Other non-image, non-audio types: always as document.

- [ ] **Step 1: Failing tests** (fake client that records calls):

```ts
it("sends file and caption to each recipient, with a pause between them", ...);  // pause called n-1 times with 3000
it("records a failure and goes on to the next recipient", ...);
it("sends a video as a document when WhatsApp refuses it as media", ...);
it("registers each send as a bot send", ...);                  // isBotSend(chatId) true inside sendMessage
it("refuses a second send while one runs", ...);               // two calls without await: one rejects
it("refuses an unknown recipient and sends nothing", ...);
it("leaves not_sent deliveries if the process stops", ...);    // never-resolving send: stored results are not_sent
it("lists groups and users, not newsletters or status", ...);
```

- [ ] **Steps 2–4:** FAIL → implement → PASS. **Step 5:** `git commit -m "feat: deliver a queued message to selected chats"`

### Task 4: Outbox API of the bot

**Files:** Create `whatsap/outbox-api.ts`, `whatsap/outbox-api.test.ts`. Modify `whatsap/internal-api.ts`, `whatsap/index.ts` (wiring), `whatsap/tools/execute-bash.tool.ts` + its test, `whatsap/env.example`.

**Interfaces — Consumes:** Tasks 1 and 3. **Produces** (all need header `x-outbox-token` = `OUTBOX_UI_TOKEN`):

| Method and path | Result |
|---|---|
| `GET /api/outbox` | `200 (OutboundMessage & { status: MessageStatus \| "sending" })[]` |
| `GET /api/outbox/:device/:id/file` | the bytes, with `Content-Type` and `Content-Disposition: inline; filename*=` |
| `GET /api/outbox/recipients/:device` | `200 Recipient[]`; `409` if not connected |
| `POST /api/outbox/:device/:id/send` `{recipientIds: string[]}` | `202` |
| `POST /api/outbox/:device/:id/discard` | `204` |

Errors: `503` if `OUTBOX_UI_TOKEN` is not set or S3 is not configured; `401` wrong token; `404` unknown; `409` for an `OutboxRefusal`; `400` bad body. Error body `{ error: string }`.

- [ ] **Step 1:** Failing tests, one for each row and each error code, plus `execute_bash` does not give `OUTBOX_UI_TOKEN` to the shell (`echo "$OUTBOX_UI_TOKEN"` prints an empty line).
- [ ] **Steps 2–4:** FAIL → implement (`handleOutboxRequest(method, pathname, token, body)` with injected outbox and delivery; compare tokens with `timingSafeEqual`; add `OUTBOX_` token to the filter in `shellEnv`) → PASS.
- [ ] **Step 5:** `git commit -m "feat: internal API for the outbox"`

### Task 5: Proxy routes in the web UI

**Files:** Create `ui/server/utils/share-proxy.ts`, `ui/server/api/share/index.get.ts`, `recipients/[device].get.ts`, `[device]/[id]/file.get.ts`, `[device]/[id]/send.post.ts`, `[device]/[id]/discard.post.ts`, `ui/tests/share-proxy.test.ts`. Modify `ui/nuxt.config.ts` (`outboxToken`, override `NUXT_OUTBOX_TOKEN`).

**Interfaces — Produces:** `isLocalRequest(host: string | undefined, origin: string | undefined): boolean` and `shareProxy(event, path: string)`. Browser paths: `/api/share...` → bot `/api/outbox...`.

`isLocalRequest`: the hostname of `Host` is `localhost`, `127.0.0.1` or `[::1]`, and `Origin`, if present, has the same host and port. Otherwise `403`. Check `device` with `requireDeviceName` and `id` as a UUID.

- [ ] **Step 1:** Failing tests: `("localhost:3000", undefined)` and `("localhost:3000", "http://localhost:3000")` → true; `("192.168.1.5:3000", …)`, `("evil.example", …)`, `("localhost:3000", "http://evil.example")`, `("localhost:3000", "null")` → false.
- [ ] **Steps 2–4:** FAIL → implement with `proxyRequest` (add the token header; never send the token to the browser) → PASS.
- [ ] **Step 5:** `git commit -m "feat: web UI routes for the outbox"`

### Task 6: Page `/share`

**Files:** Create `ui/pages/share.vue`, `ui/components/RecipientPicker.vue`, `ui/components/SharedMessage.vue` (summary and file preview, used by both lists and the confirm step), `ui/tests/share-page.test.ts`. Modify `ui/pages/index.vue` (link).

**Interfaces — Consumes:** `/api/share...` (Task 5).

- [ ] **Step 1:** Design the four steps and the two lists with Stitch (project id in the project memory; create the project and save the id if there is none). Show the screens to the user before the code.
- [ ] **Step 2:** Failing Testing Library tests, stubbed `$fetch` as in `tests/connect-pages.test.ts`:

```ts
it("lists pending messages and, apart, shared files with metadata", ...);  // name, type, size, caption, date, device, queuedFrom, status, recipients
it("goes from message to recipients to confirm, and sends only on Send", ...); // no POST before; body {recipientIds:[...]}
it("does not continue without a recipient", ...);
it("filters chats by name and marks groups", ...);
it("disables Send after the first click", ...);
it("shows the result of each recipient and sends again to the failed ones", ...);
it("Send again on a shared file opens the recipients step", ...);
it("discards only after a confirmation", ...);
it("shows the server error in an alert", ...);
```

Poll `GET /api/share` every 2 s while the status is `sending`; stop on unmount. Render text as text, never `v-html`. Preview: `img` for images, `video controls` for video, `audio controls` for audio, a download link otherwise.

- [ ] **Steps 3–5:** FAIL → implement → PASS. `git commit -m "feat: page to send a message to multiple channels"`

### Task 7: Compose, localhost and end-to-end test

**Files:** Modify `docker-compose.yml`, `whatsap-llama-cpp-stt-tts-vision.yml`, `.env.example`, `ui/playwright.config.ts`, `ui/tests/e2e/global-setup.ts`. Create `ui/tests/e2e/share.spec.ts`.

- [ ] **Step 1:** In both files the `ui` port is `"${UI_BIND_ADDRESS:-127.0.0.1}:${UI_PORT:-3000}:${UI_PORT:-3000}"`. In the WhatsApp file give `OUTBOX_UI_TOKEN: ${OUTBOX_UI_TOKEN:-}` to `whatsap` and `NUXT_OUTBOX_TOKEN: ${OUTBOX_UI_TOKEN:-}` to `ui`, plus `OUTBOX_DIR` and `OUTBOX_SEND_INTERVAL_MS` to `whatsap`. Add the four variables to `.env.example`.
- [ ] **Step 2:** `docker compose -f whatsap-llama-cpp-stt-tts-vision.yml config` shows `host_ip: 127.0.0.1` for `ui`.
- [ ] **Step 3:** The stub bot of the e2e setup answers the five outbox routes and checks the token. `share.spec.ts`: select a message, two recipients, confirm, send, see two `sent` results.
- [ ] **Step 4:** `npm run test:e2e` in `ui/` → PASS. **Step 5:** `git commit -m "config: publish the web UI on localhost and set the outbox variables"`

### Task 8: Documentation and check

**Files:** `docs/domain/*` (remove `PLANNED`, give real paths), `docs/user-guides/{features,manual,config,api}.md`, `docs/user-guides/api.yml`, `docs/changes.md`, `whatsap/CLAUDE.md`, `ui` section of `CLAUDE.md`.

- [ ] **Step 1:** Update the files. The manual gives the steps of `/share` and says that the web UI opens only on this computer.
- [ ] **Step 2:** `pnpm test` in `whatsap/`, `npm test` and `npm run build` in `ui/` → PASS.
- [ ] **Step 3:** Commit (`docs: ...`) and push the branch.
- [ ] **Step 4 (by hand, with the user):** set `OUTBOX_UI_TOKEN` in `.env`, rebuild the stack, queue a video from WhatsApp, send it to a test group and to the self chat. The bot must not answer its own message.
