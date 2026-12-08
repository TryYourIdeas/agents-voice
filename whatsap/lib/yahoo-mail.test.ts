import { describe, it, expect, vi } from "vitest";
import { yahooCredentials, replySubject, buildReferences, prepareEmail, deliverEmail, pickSentFolder, listEmails, readEmail, pageText } from "./yahoo-mail.ts";

describe("yahooCredentials", () => {
    it("reads and strips spaces from the app password", () => {
        expect(yahooCredentials({ YAHOO_EMAIL: " me@yahoo.com ", YAHOO_APP_PASSWORD: "abcd efgh ijkl mnop" } as any)).toEqual({
            user: "me@yahoo.com",
            pass: "abcdefghijklmnop",
        });
    });
    it("throws a helpful error when unset", () => {
        expect(() => yahooCredentials({} as any)).toThrow(/YAHOO_APP_PASSWORD/);
    });
});

describe("helpers", () => {
    it("prefixes Re: once", () => {
        expect(replySubject("Hello")).toBe("Re: Hello");
        expect(replySubject("RE: Hello")).toBe("RE: Hello");
    });
    it("appends the message id to references without duplicating", () => {
        expect(buildReferences("<a> <b>", "<c>")).toEqual(["<a>", "<b>", "<c>"]);
        expect(buildReferences(["<a>"], "<a>")).toEqual(["<a>"]);
        expect(buildReferences(undefined, undefined)).toEqual([]);
    });
});

describe("prepareEmail (new message)", () => {
    it("resolves a new email without any network", async () => {
        const r = await prepareEmail({ to: "a@b.com", subject: "S", body: "B" });
        expect(r).toMatchObject({ to: "a@b.com", subject: "S", text: "B", isReply: false });
    });
    it("requires a recipient and subject", async () => {
        await expect(prepareEmail({ subject: "S", body: "B" })).rejects.toThrow(/Recipient/);
        await expect(prepareEmail({ to: "a@b.com", body: "B" })).rejects.toThrow(/Subject/);
    });
});

describe("deliverEmail", () => {
    const creds = { user: "me@yahoo.com", pass: "p" };
    const email = { to: "a@b.com", subject: "S", text: "B", isReply: false };
    it("sends then files a copy in Sent", async () => {
        const sendMail = vi.fn(async () => ({ messageId: "<id1>" }));
        const appendSent = vi.fn(async () => {});
        const r = await deliverEmail(email, { creds, transport: { sendMail } as any, appendSent });
        expect(r).toEqual({ messageId: "<id1>", savedToSent: true });
        expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ from: "me@yahoo.com", to: "a@b.com", subject: "S", text: "B" }));
        const raw = appendSent.mock.calls[0][0] as Buffer;
        expect(raw.toString()).toContain("Message-ID: <id1>");
        expect(raw.toString()).toContain("Subject: S");
    });
    it("still reports success when saving to Sent fails", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        const sendMail = vi.fn(async () => ({ messageId: "<id2>" }));
        const r = await deliverEmail(email, { creds, transport: { sendMail } as any, appendSent: async () => { throw new Error("boom"); } });
        expect(r).toEqual({ messageId: "<id2>", savedToSent: false, sentFolderError: "boom" });
    });
    it("propagates SMTP failures and does not touch Sent", async () => {
        const appendSent = vi.fn();
        await expect(deliverEmail(email, { creds, transport: { sendMail: async () => { throw new Error("535 auth"); } } as any, appendSent })).rejects.toThrow(/535/);
        expect(appendSent).not.toHaveBeenCalled();
    });
});

describe("pickSentFolder", () => {
    it("prefers the \\Sent special-use folder", () => {
        expect(pickSentFolder([{ path: "Inbox" }, { path: "Sent Items", specialUse: "\\Sent" }])).toBe("Sent Items");
        expect(pickSentFolder([{ path: "Inbox" }])).toBe("Sent");
    });
});

// A stand-in for the IMAP connection: records the calls, serves canned messages.
function fakeImap(opts: { uids?: number[]; source?: string } = {}) {
    const client = {
        getMailboxLock: vi.fn(async () => ({ release: () => {} })),
        search: vi.fn(async () => opts.uids ?? []),
        fetchAll: vi.fn(async (uids: number[]) =>
            uids.map((uid) => ({
                uid,
                flags: new Set(uid % 2 ? [] : ["\\Seen"]),
                envelope: { subject: `S${uid}`, from: [{ name: "Ann", address: "ann@x.com" }], date: new Date("2026-01-02T03:04:05Z") },
            }))
        ),
        fetchOne: vi.fn(async () => (opts.source ? { source: Buffer.from(opts.source) } : false)),
        messageFlagsAdd: vi.fn(async () => true),
    };
    return { client, imap: (<T>(fn: (c: any) => Promise<T>) => fn(client)) as any };
}

describe("listEmails", () => {
    it("returns the latest messages, read or unread, newest first, without bodies", async () => {
        const { client, imap } = fakeImap({ uids: Array.from({ length: 30 }, (_, i) => i + 1) });
        const out = await listEmails({ imap });
        expect(client.search).toHaveBeenCalledWith({ all: true }, { uid: true });
        expect(out.map((e) => e.uid)).toEqual([30, 29, 28, 27, 26, 25, 24, 23, 22, 21]);
        expect(out[0]).toEqual({ uid: 30, from: "Ann <ann@x.com>", subject: "S30", date: "2026-01-02T03:04:05.000Z", unread: false });
        expect(out[1].unread).toBe(true);
        expect(client.fetchOne).not.toHaveBeenCalled();
    });
    it("filters by subject and by unread, and caps the limit", async () => {
        const { client, imap } = fakeImap({ uids: Array.from({ length: 40 }, (_, i) => i + 1) });
        const out = await listEmails({ imap, subject: " Small LLM ", unreadOnly: true, limit: 99 });
        expect(client.search).toHaveBeenCalledWith({ subject: "Small LLM", seen: false }, { uid: true });
        expect(out).toHaveLength(25);
    });
    it("does not fetch when nothing matches", async () => {
        const { client, imap } = fakeImap();
        expect(await listEmails({ imap, subject: "none" })).toEqual([]);
        expect(client.fetchAll).not.toHaveBeenCalled();
    });
});

describe("pageText", () => {
    it("walks a long text without losing characters", () => {
        const text = "a".repeat(4000) + "b".repeat(4000) + "c";
        const first = pageText(text);
        expect(first).toMatchObject({ offset: 0, total_chars: 8001, next_offset: 4000 });
        const second = pageText(text, first.next_offset);
        const last = pageText(text, second.next_offset);
        expect(last.next_offset).toBeUndefined();
        expect(first.body + second.body + last.body).toBe(text);
    });
});

describe("readEmail", () => {
    const source = `From: ann@x.com\r\nTo: me@y.com\r\nSubject: Long\r\n\r\n${"word ".repeat(2000)}`;
    it("returns one page of the body and leaves the message unread", async () => {
        const { client, imap } = fakeImap({ source });
        const out = await readEmail(7, { imap });
        expect(out).toMatchObject({ uid: 7, from: "ann@x.com", to: "me@y.com", subject: "Long", offset: 0, next_offset: 4000 });
        expect(out!.body).toHaveLength(4000);
        expect(client.messageFlagsAdd).not.toHaveBeenCalled();
    });
    it("marks it as read only when asked", async () => {
        const { client, imap } = fakeImap({ source });
        await readEmail(7, { imap, markAsRead: true });
        expect(client.messageFlagsAdd).toHaveBeenCalledWith([7], ["\\Seen"], { uid: true });
    });
    it("returns undefined for an unknown uid", async () => {
        expect(await readEmail(999, { imap: fakeImap().imap })).toBeUndefined();
    });
});
