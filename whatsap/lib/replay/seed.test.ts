import { describe, it, expect } from "vitest";
import { seedFromEvents } from "./seed.ts";

const tool = (name: string, input: unknown, content: string | null, status: string | null = "ok") => ({
    kind: "tool", name, input: input === null ? null : JSON.stringify(input), content, status,
});

describe("seedFromEvents", () => {
    it("seeds a file from a read_file event", () => {
        const r = seedFromEvents([tool("read_file", { file_path: "notes/a.txt" }, "hello")]);
        expect(r.files.get("notes/a.txt")).toBe("hello");
    });
    it("seeds inbox from a yahoo_get_new_emails JSON result", () => {
        const emails = [{ uid: 5, from: "a@b", to: "me", subject: "Hi", date: "d", body: "Body", truncated: false }];
        const r = seedFromEvents([tool("yahoo_get_new_emails", {}, JSON.stringify(emails, null, 2))]);
        expect(r.inbox).toEqual([{ uid: 5, from: "a@b", to: "me", subject: "Hi", date: "d", body: "Body" }]);
    });
    it("seeds inbox from a list and the pages read from one message", () => {
        const list = [{ uid: 9, from: "a@b", subject: "Long", date: "d", unread: true }];
        const page = (offset: number, body: string) => JSON.stringify({ uid: 9, from: "a@b", to: "me", subject: "Long", date: "d", body, offset, total_chars: 6 });
        const r = seedFromEvents([
            tool("yahoo_list_emails", {}, JSON.stringify(list)),
            tool("yahoo_read_email", { uid: 9 }, page(0, "abc")),
            tool("yahoo_read_email", { uid: 9, offset: 3 }, page(3, "def")),
            tool("yahoo_read_email", { uid: 9 }, page(0, "abc")),
        ]);
        expect(r.inbox).toEqual([{ uid: 9, from: "a@b", to: "me", subject: "Long", date: "d", body: "abcdef" }]);
    });
    it("ignores write_file events", () => {
        expect(seedFromEvents([tool("write_file", { file_path: "x", content: "y" }, "Successfully wrote")]).files.size).toBe(0);
    });
    it("ignores errored events, unparsable JSON and unsafe paths", () => {
        const r = seedFromEvents([
            tool("read_file", { file_path: "a" }, "boom", "error"),
            tool("yahoo_get_new_emails", {}, "{not json"),
            tool("read_file", { file_path: "../secret" }, "x"),
            tool("read_file", null, "x"),
            tool("read_file", { file_path: "b" }, null),
        ]);
        expect(r.files.size).toBe(0);
        expect(r.inbox).toEqual([]);
    });
    it("de-duplicates emails by uid", () => {
        const e = JSON.stringify([{ uid: 1, from: "a", to: "b", subject: "s", body: "x" }]);
        expect(seedFromEvents([tool("yahoo_get_new_emails", {}, e), tool("yahoo_get_new_emails", {}, e)]).inbox).toHaveLength(1);
    });
    it("empty events give an empty sandbox", () => {
        expect(seedFromEvents([])).toEqual({ files: new Map(), inbox: [] });
    });
});

describe("seedFromEvents and storage mounts", () => {
    it("seeds files read through /s3 and /local paths", () => {
        const read = (file_path: string) => ({ kind: "tool", name: "read_file", status: "ok", input: JSON.stringify({ file_path }), content: file_path });
        const { files } = seedFromEvents([read("/s3/r/a.md"), read("/local/b.md"), read("/etc/passwd")] as any);
        expect([...files.keys()]).toEqual(["/s3/r/a.md", "b.md"]);
    });
});

describe("turns logged before the file tools were renamed", () => {
    it("still seeds a file from a my_read_file event", () => {
        const r = seedFromEvents([{ kind: "tool", name: "my_read_file", status: "ok", input: JSON.stringify({ file_path: "old.txt" }), content: "old" } as any]);
        expect(r.files.get("old.txt")).toBe("old");
    });
});
