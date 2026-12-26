import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createLocalDriver, createStorage } from "@jlabrada/storage";
import { createOutbox, MAX_FILE_BYTES, OutboxRefusal, statusOf, type Delivery, type Outbox } from "./outbox.ts";

let root: string;
let outbox: Outbox;
let clock: number;
const data = new Uint8Array([1, 2, 3]);
const queue = (input: Partial<Parameters<Outbox["queue"]>[0]> = {}) =>
    outbox.queue({ device: "primary", queuedFrom: "Family", text: "hello", ...input });
const delivery = (recipientId: string, result: Delivery["result"]): Delivery => ({ recipientId, recipientName: recipientId, result });

beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "outbox-"));
    clock = 0;
    outbox = createOutbox(createStorage({ local: createLocalDriver(root) }), "outbox", () => new Date(++clock * 1000));
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe("outbox", () => {
    it("keeps a copy of the file and its metadata", async () => {
        const m = await queue({ file: { name: "a/Ñandú video.mp4", data } });
        expect(m.file).toEqual({ name: "Ñandú video.mp4", mimeType: "video/mp4", size: 3 });
        expect(new Uint8Array(await outbox.loadFile(m))).toEqual(data);
        expect(await outbox.get("primary", m.id)).toEqual(m);
    });

    it("uses application/octet-stream for an unknown type", async () => {
        expect((await queue({ file: { name: "notes", data } })).file?.mimeType).toBe("application/octet-stream");
    });

    it("renames a file called message.json", async () => {
        const m = await queue({ file: { name: "message.json", data } });
        expect(m.file?.name).toBe("file-message.json");
        expect((await outbox.get("primary", m.id))?.text).toBe("hello");
    });

    it.each(["@ai hello", "  @AI x", "!ping"])("refuses the text %s", async (text) => {
        await expect(queue({ text })).rejects.toThrow(OutboxRefusal);
        expect(await outbox.list()).toEqual([]);
    });

    it("refuses a message with no text and no file", async () => {
        await expect(queue({ text: "  " })).rejects.toThrow(OutboxRefusal);
    });

    it("refuses a file larger than 64 MB", async () => {
        await expect(queue({ file: { name: "big.bin", data: new Uint8Array(MAX_FILE_BYTES + 1) } })).rejects.toThrow(/64 MB/);
    });

    it("lists newest first, over all devices, and skips a broken record", async () => {
        const first = await queue();
        const second = await queue({ device: "work" });
        fs.mkdirSync(path.join(root, "outbox/primary/broken"), { recursive: true });
        fs.writeFileSync(path.join(root, "outbox/primary/broken/message.json"), "{");
        expect((await outbox.list()).map((m) => m.id)).toEqual([second.id, first.id]);
    });

    it("derives the status from the latest delivery of each recipient", async () => {
        const m = await queue();
        expect(statusOf(m)).toBe("pending");
        expect(statusOf({ ...m, deliveries: [delivery("a", "sent"), delivery("b", "failed")] })).toBe("partly_failed");
        expect(statusOf({ ...m, deliveries: [delivery("a", "failed"), delivery("a", "sent")] })).toBe("sent");
    });

    it("discards a never-sent message with its file", async () => {
        const m = await queue({ file: { name: "a.png", data } });
        await outbox.discard("primary", m.id);
        expect(await outbox.list()).toEqual([]);
        await expect(outbox.loadFile(m)).rejects.toThrow();
    });

    it("refuses to discard a message that was sent to someone", async () => {
        const m = await queue();
        await outbox.save({ ...m, deliveries: [delivery("a", "sent")] });
        await expect(outbox.discard("primary", m.id)).rejects.toThrow(OutboxRefusal);
    });

    it("finds nothing for an id or device with path characters", async () => {
        const m = await queue();
        expect(await outbox.get("..", m.id)).toBeUndefined();
        expect(await outbox.get("primary", "../primary/" + m.id)).toBeUndefined();
    });
});
