import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLocalDriver, createStorage } from "@jlabrada/storage";
import { createOutbox, OutboxRefusal, statusOf, type Outbox } from "./outbox.ts";
import { createDelivery } from "./outbox-delivery.ts";
import { isBotSend, resetOwnMessages } from "./own-messages.ts";

let root: string;
let outbox: Outbox;
const recipients = [
    { id: "a@c.us", name: "Ana", isGroup: false },
    { id: "b@g.us", name: "Team", isGroup: true },
];
const sendMessage = vi.fn();
const pause = vi.fn(async () => {});
const delivery = () => createDelivery({ outbox, clientOf: (d) => (d === "primary" ? { sendMessage } : undefined), recipientsOf: async () => recipients, pause });
const queue = (file?: string, device = "primary") =>
    outbox.queue({ device, queuedFrom: "x", text: "hello", ...(file ? { file: { name: file, data: new Uint8Array([1]) } } : {}) });
const send = async (id: string, to = ["a@c.us", "b@g.us"]) => (await delivery().send("primary", id, to)).done;
const results = async (id: string) => (await outbox.get("primary", id))!.deliveries.map((d) => [d.recipientName, d.result]);

beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "delivery-"));
    outbox = createOutbox(createStorage({ local: createLocalDriver(root) }), "outbox");
    sendMessage.mockReset().mockResolvedValue({});
    pause.mockClear();
    resetOwnMessages();
    vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe("delivery", () => {
    it("sends file and caption to each recipient, with a pause between them", async () => {
        const m = await queue("a.png");
        await send(m.id);
        expect(sendMessage.mock.calls.map((c) => c[0])).toEqual(["a@c.us", "b@g.us"]);
        expect(sendMessage.mock.calls[0][1]).toMatchObject({ mimetype: "image/png", filename: "a.png", data: "AQ==" });
        expect(sendMessage.mock.calls[0][2]).toEqual({ caption: "hello" });
        expect(pause.mock.calls).toEqual([[3000]]);
        expect(await results(m.id)).toEqual([["Ana", "sent"], ["Team", "sent"]]);
    });

    it("sends a text alone as text, and other files as a document", async () => {
        await send((await queue()).id, ["a@c.us"]);
        expect(sendMessage.mock.calls[0].slice(0, 2)).toEqual(["a@c.us", "hello"]);
        await send((await queue("r.pdf")).id, ["a@c.us"]);
        expect(sendMessage.mock.calls[1][2]).toEqual({ caption: "hello", sendMediaAsDocument: true });
    });

    it("records a failure and goes on to the next recipient", async () => {
        sendMessage.mockRejectedValueOnce(new Error("blocked"));
        const m = await queue();
        await send(m.id);
        expect(await results(m.id)).toEqual([["Ana", "failed"], ["Team", "sent"]]);
        expect(statusOf((await outbox.get("primary", m.id))!)).toBe("partly_failed");
    });

    it("sends a video as a document when WhatsApp refuses it as media", async () => {
        sendMessage.mockRejectedValueOnce(new Error("codec"));
        const m = await queue("v.mp4");
        await send(m.id, ["a@c.us"]);
        expect(sendMessage.mock.calls[1][2]).toEqual({ caption: "hello", sendMediaAsDocument: true });
        expect(await results(m.id)).toEqual([["Ana", "sent"]]);
    });

    it("registers each send as a bot send", async () => {
        sendMessage.mockImplementation(async (chatId: string) => {
            expect(isBotSend(chatId)).toBe(true);
            return {};
        });
        await send((await queue()).id);
        expect(sendMessage).toHaveBeenCalledTimes(2);
    });

    it("refuses a second send while one runs", async () => {
        const m = await queue();
        const d = delivery();
        const both = await Promise.allSettled([d.send("primary", m.id, ["a@c.us"]), d.send("primary", m.id, ["a@c.us"])]);
        expect(both.map((r) => r.status)).toEqual(["fulfilled", "rejected"]);
        await (both[0] as PromiseFulfilledResult<{ done: Promise<void> }>).value.done;
        expect(sendMessage).toHaveBeenCalledTimes(1);
        expect(d.isSending("primary", m.id)).toBe(false);
    });

    it.each([
        ["an unknown recipient", "primary", ["a@c.us", "z@c.us"]],
        ["no recipient", "primary", []],
        ["a device that is not connected", "work", ["a@c.us"]],
    ])("refuses %s and sends nothing", async (_case, device, to) => {
        const m = await queue(undefined, device);
        await expect(delivery().send(device, m.id, to)).rejects.toThrow(OutboxRefusal);
        expect(sendMessage).not.toHaveBeenCalled();
    });

    it("leaves not_sent deliveries when a send never ends", async () => {
        sendMessage.mockReturnValue(new Promise(() => {}));
        const m = await queue();
        await delivery().send("primary", m.id, ["a@c.us", "b@g.us"]);
        expect(await results(m.id)).toEqual([["Ana", "not_sent"], ["Team", "not_sent"]]);
    });
});
