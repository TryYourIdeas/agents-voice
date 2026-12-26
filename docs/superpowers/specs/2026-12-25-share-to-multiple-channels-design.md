# Send a message to multiple channels — design

## Intent
The user asks an agent (in WhatsApp or in the extension side panel) to queue a message. A message can have text, a
file (image, video, animation or other), or both. In the web UI, the user selects a pending message, selects the
recipients, confirms, and sends it.

## Goals
- A web UI page, **Send message to multiple channels**, with these steps: pending messages → recipients → confirm → result.
- The agent can put a message in the list. Only the user can send it, from the web UI.
- The list is kept in a directory in Amazon S3.
- A list of shared files, with their metadata, from which the user can **send again**.

## Non-goals
- No send from the agent, the chat or the side panel.
- No WhatsApp Channels (newsletters). A "channel" is a chat: a group or a user.
- No list of all the files that the system creates. Only files queued to share.
- No schedule of a send. No editor for new messages or file upload in the web UI.
- No login for the web UI. Instead, the Compose files publish the web UI only on `127.0.0.1`.

## Approaches
1. **The bot keeps the list, with a copy of each file (selected).** One process writes the list and sends. What the
   user sees is what is sent. Uses more storage.
2. A database that the bot and the web UI share. Easy to search, but the bot must poll it.
3. The list keeps only the file path. Less storage, but the file can change before the send.

The user selected approach 1, with the list in Amazon S3.

## Domain model
New bounded context **Outbound Sharing** in `whatsap/`. Terms: **Pending message**, **Recipient**, **Delivery**.
Aggregate: `OutboundMessage`; a **Pending message** is one that waits to be sent. **Shared file** is its file
with its metadata. Commands: `queue`, `send(recipients)`, `discard`. Events: `MessageQueued`,
`DeliveryCompleted`, `DeliveryFailed`, `MessageDiscarded`. Details: `docs/domain/model.md`.

## Design

### Storage
- Directory `OUTBOX_DIR`, default `/s3/outbox`. Layout: `<device>/<id>/message.json` and the file copy.
- The directory is outside the folder of each device, so the file tools of the agent cannot read or change it.
- Without S3 settings, the tool and the page show that S3 is not configured. There is no local fallback.
- The file copy and `message.json` stay after the send. **Discard** of a message that was never sent removes both.
- `message.json` has the metadata: file name, type, size, caption, queue date, device, where the request came from
  (chat name or side panel), and each delivery (recipient, date, result).

### Agent tool `queue_message`
- Input: `text` (optional), `file` (optional). At least one is necessary.
- `file` is a path in the folder of the device (`/local/...` or `/s3/...`), a file link from the generation MCP
  server, or an output link of `generate-posts` (added 2026-12-25). Other links are refused. To queue a file from the web, the agent downloads it first.
- Maximum file size: 64 MB.
- Text that starts with `@ai` or `!ping` is refused: the bot would read its own message as a request.
- Offered to the default agent, to `post-writer`, and to the side panel profile.
- The result tells the user to send the message from the web UI.

### Internal API of the bot
List pending messages, get a file (preview), list the chats of a device, send, discard. Each call needs the header
token `OUTBOX_UI_TOKEN`, which the web UI has. `execute_bash` does not get this variable.

### Delivery
- Recipients are chats of the device that queued the message. The bot checks each chat id before the send.
- The bot sends to one recipient at a time, with a pause (`OUTBOX_SEND_INTERVAL_MS`, default 3000).
- It records the result for each recipient. The user can send again to the recipients that failed.
- A second send of a message that is in progress is refused.
- After a restart, a send does not continue. The recipients without a result show as not sent.
- Each send is registered as a bot send, so that the bot does not read its own message as a request.
- If WhatsApp refuses a video or an animation as media, the bot sends it as a document.

### Shared files list
The page has a second list, **Shared files**: each queued file with its metadata and status. It is made from the
`message.json` records, so there is no second index to keep correct. **Send again** starts at step 2 (recipients) and
adds new deliveries to the same record.

### Web UI (`ui/`, route `/share`)
1. Pending messages: device, text, file name and preview, date. Actions: **Select**, **Discard**.
2. Recipients: chats with a search box, groups and users marked. At least one is necessary.
3. Confirm: full text, file preview, recipients and their number. **Send** and **Back**.
4. Result: the status of each recipient, updated until the end. **Send again to failed**.

The server routes refuse a request with a `Host` that is not this computer, or an `Origin` of another site.
`UI_BIND_ADDRESS` (default `127.0.0.1`) sets where Compose publishes the web UI. This also applies to the device,
model and log pages. The screens are designed in Stitch first.

## Tests
Vitest for the rules of the list and the delivery (with fake storage and a fake WhatsApp client), Testing Library for
the page, one Playwright script for the four steps. A real send is checked by hand.

## Risks
- The web UI has no login. Any user or program on this computer can send the pending messages.
- `execute_bash` has no sandbox, so the token is not a full protection against the agent.
- Another container of the Compose network, thus also `execute_bash`, can call the web UI with a false `Host`.
  The web UI then adds the token. This needs no secret. Only a login closes it.
- WhatsApp can flag an account that sends the same message to many chats.
