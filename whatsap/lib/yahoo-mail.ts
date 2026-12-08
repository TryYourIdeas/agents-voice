import "dotenv/config";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import nodemailer from "nodemailer";

// Yahoo Mail over IMAP (read) + SMTP (send), authenticated with an App Password
// (Yahoo account > Security > Generate app password). The normal account
// password does not work for third-party clients.
// Servers: https://help.yahoo.com/kb/SLN3697.html

export const YAHOO_IMAP = { host: "imap.mail.yahoo.com", port: 993, secure: true };
export const YAHOO_SMTP = { host: "smtp.mail.yahoo.com", port: 465, secure: true };

export const MAX_BODY_CHARS = 4000; // also the page size of readEmail
export const DEFAULT_LIMIT = 10;
export const MAX_LIMIT = 25;

export interface YahooCredentials {
    user: string;
    pass: string;
}

export function yahooCredentials(env: NodeJS.ProcessEnv = process.env): YahooCredentials {
    const user = env.YAHOO_EMAIL?.trim();
    const pass = env.YAHOO_APP_PASSWORD?.replace(/\s+/g, "");
    if (!user || !pass) {
        throw new Error("Yahoo mail is not configured: set YAHOO_EMAIL and YAHOO_APP_PASSWORD (an app password, not the account password) in .env");
    }
    return { user, pass };
}

/** One line of the inbox listing: deliberately no body, so a listing stays small in the model's context. */
export interface EmailHeader {
    uid: number;
    from: string;
    subject: string;
    date?: string;
    unread: boolean;
}

export interface EmailPage {
    uid: number;
    from: string;
    to: string;
    subject: string;
    date?: string;
    body: string;
    offset: number;
    total_chars: number;
    /** pass back as `offset` to read on; absent on the last page */
    next_offset?: number;
}

/** Runs `fn` on a logged-in IMAP connection; injectable for tests. */
export type ImapRunner = <T>(fn: (client: ImapFlow) => Promise<T>) => Promise<T>;

const cleanText = (text: string): string => text.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();

export function pageText(text: string, offset = 0, size = MAX_BODY_CHARS): Pick<EmailPage, "body" | "offset" | "total_chars" | "next_offset"> {
    const end = offset + size;
    return { body: text.slice(offset, end), offset, total_chars: text.length, ...(end < text.length ? { next_offset: end } : {}) };
}

export function replySubject(subject: string | undefined): string {
    const s = (subject ?? "").trim();
    return /^re:/i.test(s) ? s : `Re: ${s}`.trim();
}

export function buildReferences(references: string | string[] | undefined, messageId: string | undefined): string[] {
    const refs = Array.isArray(references) ? references : references ? references.split(/\s+/).filter(Boolean) : [];
    return messageId && !refs.includes(messageId) ? [...refs, messageId] : refs;
}

function quote(text: string): string {
    return text
        .split("\n")
        .map((l) => `> ${l}`)
        .join("\n");
}

async function withImap<T>(creds: YahooCredentials, fn: (c: ImapFlow) => Promise<T>): Promise<T> {
    const client = new ImapFlow({ ...YAHOO_IMAP, auth: creds, logger: false });
    // ImapFlow emits 'error' on socket problems; without a listener it crashes the process.
    client.on("error", (e) => console.error("[yahoo-mail] imap error:", e?.message ?? e));
    await client.connect();
    try {
        return await fn(client);
    } finally {
        await client.logout().catch(() => {});
    }
}

async function withInbox<T>(opts: { imap?: ImapRunner; creds?: YahooCredentials }, fn: (c: ImapFlow) => Promise<T>): Promise<T> {
    const run: ImapRunner = opts.imap ?? ((f) => withImap(opts.creds ?? yahooCredentials(), f));
    return run(async (client) => {
        const lock = await client.getMailboxLock("INBOX");
        try {
            return await fn(client);
        } finally {
            lock.release();
        }
    });
}

/** The latest INBOX messages, read or unread, newest first. Headers only. */
export async function listEmails(
    opts: { limit?: number; subject?: string; unreadOnly?: boolean; imap?: ImapRunner; creds?: YahooCredentials } = {}
): Promise<EmailHeader[]> {
    const limit = Math.min(Math.max(opts.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);
    const subject = opts.subject?.trim();
    const criteria = { ...(subject ? { subject } : {}), ...(opts.unreadOnly ? { seen: false } : {}) };
    return withInbox(opts, async (client) => {
        const found = ((await client.search(Object.keys(criteria).length ? criteria : { all: true }, { uid: true })) || []) as number[];
        const wanted = [...found].sort((a, b) => a - b).slice(-limit);
        if (process.env.NUXT_ADD_DEBUG_LOGS === "true") console.log(`[yahoo-mail] [trace] list: ${found.length} match, returning ${wanted.length}`);
        if (!wanted.length) return [];
        const messages = await client.fetchAll(wanted, { envelope: true, flags: true }, { uid: true });
        return messages
            .sort((a, b) => b.uid - a.uid)
            .map((m) => ({
                uid: m.uid,
                from: (m.envelope?.from ?? []).map((a) => (a.name ? `${a.name} <${a.address}>` : (a.address ?? ""))).join(", "),
                subject: m.envelope?.subject ?? "(no subject)",
                date: m.envelope?.date ? new Date(m.envelope.date).toISOString() : undefined,
                unread: !m.flags?.has("\\Seen"),
            }));
    });
}

/** One page of a single INBOX message's plain-text body; undefined if there is no such UID. */
export async function readEmail(
    uid: number,
    opts: { offset?: number; markAsRead?: boolean; imap?: ImapRunner; creds?: YahooCredentials } = {}
): Promise<EmailPage | undefined> {
    return withInbox(opts, async (client) => {
        // `source` fetch has BODY.PEEK semantics: it does not set \Seen
        const msg = await client.fetchOne(String(uid), { source: true }, { uid: true });
        if (!msg || !msg.source) return undefined;
        const parsed = await simpleParser(msg.source);
        if (opts.markAsRead) await client.messageFlagsAdd([uid], ["\\Seen"], { uid: true });
        return {
            uid,
            from: parsed.from?.text ?? "",
            to: Array.isArray(parsed.to) ? parsed.to.map((t) => t.text).join(", ") : (parsed.to?.text ?? ""),
            subject: parsed.subject ?? "(no subject)",
            date: parsed.date?.toISOString(),
            ...pageText(cleanText(parsed.text ?? ""), opts.offset),
        };
    });
}

export interface DraftInput {
    to?: string;
    cc?: string;
    subject?: string;
    body: string;
    /** UID (from yahoo_list_emails) of the INBOX message being replied to. */
    replyToUid?: number;
    creds?: YahooCredentials;
}

/** A fully resolved outgoing message: what the user confirms is exactly what is sent. */
export interface PreparedEmail {
    to: string;
    cc?: string;
    subject: string;
    text: string;
    inReplyTo?: string;
    references?: string[];
    isReply: boolean;
}

/** Resolves recipient/subject/threading/quote (fetching the original for replies). Sends nothing. */
export async function prepareEmail(input: DraftInput): Promise<PreparedEmail> {
    let { to, subject, body: text } = input;
    let inReplyTo: string | undefined;
    let references: string[] | undefined;

    if (input.replyToUid !== undefined) {
        const creds = input.creds ?? yahooCredentials();
        const original = await withImap(creds, async (client) => {
            const lock = await client.getMailboxLock("INBOX");
            try {
                const msg = await client.fetchOne(String(input.replyToUid), { source: true }, { uid: true });
                return msg && msg.source ? await simpleParser(msg.source) : null;
            } finally {
                lock.release();
            }
        });
        if (!original) throw new Error(`No message with UID ${input.replyToUid} in INBOX`);
        to = to ?? original.replyTo?.text ?? original.from?.text;
        subject = subject ?? replySubject(original.subject);
        inReplyTo = original.messageId;
        references = buildReferences(original.references, original.messageId);
        const when = original.date ? original.date.toUTCString() : "an earlier date";
        text = `${text}\n\nOn ${when}, ${original.from?.text ?? "the sender"} wrote:\n${quote((original.text ?? "").trim())}`;
    }

    if (!to) throw new Error("Recipient required: pass `to`, or `reply_to_uid` to reply to a received message");
    if (!subject) throw new Error("Subject required when sending a new email");
    return { to, cc: input.cc, subject, text, inReplyTo, references, isReply: input.replyToUid !== undefined };
}

/** Finds the Sent mailbox by its \\Sent special-use flag, falling back to the name "Sent". */
export function pickSentFolder(boxes: { path: string; specialUse?: string }[]): string {
    return boxes.find((b) => b.specialUse === "\\Sent")?.path ?? "Sent";
}

/** Copies the sent message into the IMAP Sent folder (Yahoo's SMTP does not do this itself). */
export async function appendToSent(raw: Buffer, creds: YahooCredentials): Promise<void> {
    await withImap(creds, async (client) => {
        const folder = pickSentFolder(await client.list());
        await client.append(folder, raw, ["\\Seen"]);
    });
}

export interface DeliverOptions {
    creds?: YahooCredentials;
    /** injectable for tests */
    transport?: Pick<nodemailer.Transporter, "sendMail">;
    appendSent?: (raw: Buffer, creds: YahooCredentials) => Promise<void>;
}

export interface DeliverResult {
    messageId: string;
    savedToSent: boolean;
    sentFolderError?: string;
}

export async function deliverEmail(p: PreparedEmail, opts: DeliverOptions = {}): Promise<DeliverResult> {
    const creds = opts.creds ?? yahooCredentials();
    const transport = opts.transport ?? nodemailer.createTransport({ ...YAHOO_SMTP, auth: creds });
    const message = {
        from: creds.user,
        to: p.to,
        cc: p.cc,
        subject: p.subject,
        text: p.text,
        inReplyTo: p.inReplyTo,
        references: p.references,
    };
    const info = await transport.sendMail(message);
    // The mail is already out; failing to file a copy must not look like a failed send.
    try {
        const raw = await composeRaw({ ...message, messageId: info.messageId });
        await (opts.appendSent ?? appendToSent)(raw, creds);
        return { messageId: info.messageId, savedToSent: true };
    } catch (e: any) {
        console.error("[yahoo-mail] sent, but could not save a copy to Sent:", e?.message ?? e);
        return { messageId: info.messageId, savedToSent: false, sentFolderError: e?.message ?? String(e) };
    }
}

async function composeRaw(message: nodemailer.SendMailOptions): Promise<Buffer> {
    const t = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: "windows" });
    const info: any = await t.sendMail(message);
    return info.message as Buffer;
}
