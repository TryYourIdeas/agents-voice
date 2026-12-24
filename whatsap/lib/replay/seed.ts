// lib/replay/seed.ts
//
// Rebuilds the starting state of a replay sandbox from what the ORIGINAL run saw: the results of its
// file reads and mailbox reads, as stored in the `events` table. Pure function; never throws.

import type { SandboxEmail } from "./sandbox.ts";

export interface SeedEvent {
    kind: string;
    name: string | null;
    input: string | null;
    content: string | null;
    status: string | null;
}

function parse(s: string | null): any {
    if (!s) return undefined;
    try {
        return JSON.parse(s);
    } catch {
        return undefined;
    }
}

function safeRelative(p: unknown): string | undefined {
    if (typeof p !== "string" || !p.trim() || p.split(/[\\/]/).includes("..")) return undefined;
    const local = p.replace(/^\/local\/+/, "");
    if (local.startsWith("/") && !local.startsWith("/s3/")) return undefined;
    return local.replace(/\\/g, "/").replace(/^\.\//, "");
}

/** Adds a logged email once; returns the inbox entry, or undefined if the value is not an email. */
function addEmail(inbox: Map<number, SandboxEmail>, m: any): SandboxEmail | undefined {
    if (typeof m?.uid !== "number") return undefined;
    if (!inbox.has(m.uid)) {
        inbox.set(m.uid, { uid: m.uid, from: String(m.from ?? ""), to: String(m.to ?? ""), subject: String(m.subject ?? ""), ...(m.date ? { date: String(m.date) } : {}), body: String(m.body ?? "") });
    }
    return inbox.get(m.uid);
}

export function seedFromEvents(events: SeedEvent[]): { files: Map<string, string>; inbox: SandboxEmail[] } {
    const files = new Map<string, string>();
    const inbox = new Map<number, SandboxEmail>();
    for (const e of events) {
        if (e.kind !== "tool" || e.status === "error" || e.content == null) continue;
        if (e.name === "read_file" || e.name === "my_read_file") { // my_read_file: its name in older turns
            const p = safeRelative(parse(e.input)?.file_path);
            if (p && !files.has(p)) files.set(p, e.content);
        } else if (e.name === "yahoo_list_emails" || e.name === "yahoo_get_new_emails") {
            // yahoo_get_new_emails: the tool turns logged before the list/read split used.
            const list = parse(e.content);
            if (Array.isArray(list)) for (const m of list) addEmail(inbox, m);
        } else if (e.name === "yahoo_read_email") {
            const page = parse(e.content);
            const email = addEmail(inbox, { ...page, body: "" });
            if (!email) continue;
            email.to ||= String(page.to ?? "");
            // append only the next page in sequence, so a re-read does not duplicate text
            if (page.offset === email.body.length) email.body += String(page.body ?? "");
        }
    }
    return { files, inbox: [...inbox.values()] };
}
