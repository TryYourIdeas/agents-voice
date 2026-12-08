# Yahoo Mail (mail agent)

List, find and read Yahoo emails and draft/reply to them from WhatsApp. Sending always needs the user's `yes`.

## Setup
1. Yahoo Account > Security > **Generate app password** (the normal password is rejected by IMAP/SMTP).
2. In `.env`: `YAHOO_EMAIL=you@yahoo.com`, `YAHOO_APP_PASSWORD=<app password>` (spaces are ignored).
3. Servers used: IMAP `imap.mail.yahoo.com:993` (SSL), SMTP `smtp.mail.yahoo.com:465` (SSL).

## Usage
- `@ai mail show my 10 latest emails` — sender, subject and date, read or unread (nothing is marked read unless asked).
- `@ai mail check my new email` — the same, unread only.
- `@ai mail read the email 'Subject words'` — finds it by subject, however old, and reads it.
- `@ai mail reply to number 2 saying I agree` — drafts a reply (recipient, `Re:` subject, threading and quote are automatic).
- The default agent also delegates mail requests to the `mail` agent.
- Polling is on demand only; there is no background check.

## Confirmation flow
```mermaid
sequenceDiagram
    participant U as User (WhatsApp)
    participant B as bot.ts
    participant A as mail agent
    participant P as pending-mail store
    participant Y as Yahoo (SMTP/IMAP)
    U->>B: @ai mail reply to #2 ...
    B->>A: request
    A->>P: yahoo_draft_email (queue draft, nothing sent)
    A-->>U: draft preview, "reply yes to send"
    U->>B: yes
    B->>P: take pending draft (matched in code, not by the LLM)
    B->>Y: SMTP send + IMAP append to Sent
    B-->>U: Email sent
```
- One pending draft per chat; a new draft replaces it; drafts expire after 15 minutes and are lost on restart (fails safe).
- `no`/`cancel` discards. Only plain text `yes`/`no`-style replies count; voice notes do not confirm.
- Email bodies are treated as untrusted data by the agent; the send gate does not depend on the LLM.

## Code
`lib/yahoo-mail.ts` (IMAP/SMTP), `lib/pending-mail.ts` (gate), `tools/yahoo-mail.tool.ts` (`yahoo_list_emails`, `yahoo_read_email`, `yahoo_draft_email`), `agents/mail/`, gate in `bot.ts`. The tools are named-agent-only (`named-agents.ts`), so the default agent cannot call them directly.

## Limits
Inbox only. A listing holds at most 25 emails (default 10) and no bodies. A body is read in 4000-character pages; every
page stays in the conversation, so a very long email can still fill a small model context. Plain text only, no
attachments; the full message source is downloaded for each page.
