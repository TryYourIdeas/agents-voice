import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLocalDriver, createStorage, NotConfigured } from "@jlabrada/storage";
import { createOutbox, type Outbox } from "./lib/outbox.ts";
import { createDelivery } from "./lib/outbox-delivery.ts";
import { createOutboxApi } from "./outbox-api.ts";

let root: string;
let outbox: Outbox;
let connected: boolean;
const sendMessage = vi.fn(async () => ({}));
const chats = [{ id: "a@c.us", name: "Ana", isGroup: false }];

function api(overrides: { token?: string; outbox?: Outbox } = {}) {
    const clientOf = () => (connected ? { sendMessage } : undefined);
    const box = overrides.outbox ?? outbox;
    const handle = createOutboxApi({
        outbox: box,
        delivery: createDelivery({ outbox: box, clientOf, recipientsOf: async () => chats }),
        clientOf,
        recipientsOf: async () => chats,
        token: "token" in overrides ? overrides.token : "secret",
    });
    return (method: string, pathname: string, body = "", token: string | undefined = "secret") => handle(method, pathname, token, body);
}
const queue = () => outbox.queue({ device: "primary", queuedFrom: "x", text: "hi", file: { name: "Ñ a.png", data: new Uint8Array([7]) } });

beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "api-"));
    outbox = createOutbox(createStorage({ local: createLocalDriver(root) }), "outbox");
    connected = true;
    sendMessage.mockClear();
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe("outbox API", () => {
    it("lists messages with their status", async () => {
        const m = await queue();
        expect(await api()("GET", "/api/outbox")).toMatchObject({ status: 200, body: [{ id: m.id, status: "pending" }] });
    });

    it("gives the file of a message", async () => {
        const m = await queue();
        const r = await api()("GET", `/api/outbox/primary/${m.id}/file`);
        expect(r.status).toBe(200);
        expect(r.headers).toEqual({
            "Content-Type": "image/png",
            "Content-Disposition": "inline; filename*=UTF-8''%C3%91%20a.png",
            "X-Content-Type-Options": "nosniff",
        });
        expect([...(r.body as Uint8Array)]).toEqual([7]);
    });

    it("lists the chats of a connected device", async () => {
        expect(await api()("GET", "/api/outbox/recipients/primary")).toMatchObject({ status: 200, body: chats });
        connected = false;
        expect((await api()("GET", "/api/outbox/recipients/primary")).status).toBe(409);
    });

    it("sends to the chosen chats", async () => {
        const m = await queue();
        expect((await api()("POST", `/api/outbox/primary/${m.id}/send`, '{"recipientIds":["a@c.us"],"seen":0}')).status).toBe(202);
        await vi.waitFor(async () => expect((await outbox.get("primary", m.id))!.deliveries[0].result).toBe("sent"));
    });

    it("discards a message", async () => {
        const m = await queue();
        expect((await api()("POST", `/api/outbox/primary/${m.id}/discard`)).status).toBe(204);
        expect(await outbox.list()).toEqual([]);
    });

    it("answers 503 without a token setting or without S3", async () => {
        expect((await api({ token: undefined })("GET", "/api/outbox")).status).toBe(503);
        const noS3 = { list: async () => { throw new NotConfigured("S3 storage is not configured (set STORAGE_S3_BUCKET)."); } } as unknown as Outbox;
        expect(await api({ outbox: noS3 })("GET", "/api/outbox")).toEqual({ status: 503, body: { error: expect.stringContaining("S3") } });
    });

    it("answers 401 to a wrong or missing token", async () => {
        expect((await api()("GET", "/api/outbox", "", "wrong")).status).toBe(401);
        expect((await api()("GET", "/api/outbox", "", "")).status).toBe(401);
    });

    it("answers 404, 409 and 400", async () => {
        const id = "00000000-0000-0000-0000-000000000000";
        expect((await api()("POST", `/api/outbox/primary/${id}/discard`)).status).toBe(404);
        expect((await api()("GET", `/api/outbox/primary/${id}/file`)).status).toBe(404);
        expect((await api()("GET", "/api/outbox/nope")).status).toBe(404);
        const m = await queue();
        connected = false;
        expect((await api()("POST", `/api/outbox/primary/${m.id}/send`, '{"recipientIds":["a@c.us"],"seen":0}')).status).toBe(409);
        expect((await api()("POST", `/api/outbox/primary/${m.id}/send`, "{")).status).toBe(400);
        expect((await api()("POST", `/api/outbox/primary/${m.id}/send`, '{"recipientIds":"a"}')).status).toBe(400);
    });
});
