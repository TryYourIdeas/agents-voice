import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { queueMessageTool } from "./queue-message.tool.ts";
import { outboxFromEnv } from "../lib/outbox-source.ts";
import { browserToolsOf } from "../browser-agent.ts";

const config = { configurable: { thread_id: "device:primary:123@lid" } };
const cwd = process.cwd();
let root: string;

beforeAll(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "queue-"));
    process.chdir(root);
    fs.mkdirSync("devices/primary", { recursive: true });
    fs.writeFileSync("devices/primary/pic.png", "png");
});
afterAll(() => {
    process.chdir(cwd);
    fs.rmSync(root, { recursive: true, force: true });
});
afterEach(() => vi.unstubAllEnvs());

describe("queue_message", () => {
    it("queues and tells the user to send from the web UI", async () => {
        vi.stubEnv("OUTBOX_DIR", "outbox");
        const result = await queueMessageTool.invoke({ text: "hello", file: "pic.png" }, config);
        expect(result).toMatch(/web UI/);
        const [queued] = await outboxFromEnv().list();
        expect(queued).toMatchObject({ device: "primary", text: "hello", queuedFrom: "123@lid", file: { name: "pic.png" } });
    });

    it("says that S3 is not configured", async () => {
        vi.stubEnv("OUTBOX_DIR", "/s3/outbox");
        vi.stubEnv("STORAGE_S3_BUCKET", "");
        expect(await queueMessageTool.invoke({ text: "hi" }, config)).toMatch(/S3 storage is not configured/);
    });

    it("returns the refusal text instead of throwing", async () => {
        vi.stubEnv("OUTBOX_DIR", "outbox");
        expect(await queueMessageTool.invoke({ text: "@ai hi" }, config)).toMatch(/cannot start with @ai/);
        expect(await queueMessageTool.invoke({ file: "missing.png" }, config)).toMatch(/could not queue/i);
    });

    it("is offered to the side panel", () => {
        expect(browserToolsOf("math-coach").map((t) => t.name)).toContain("queue_message");
    });
});
