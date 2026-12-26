import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { loadSource, originOf } from "./outbox-source.ts";

const config = { configurable: { thread_id: "device:primary:123@lid" } };
const env = {
    GENERATION_MCP_URL: "http://generation-mcp:3120/mcp",
    GENERATION_MCP_TOKEN: "t",
    GENERATE_POSTS_URL: "http://generate-posts:3000",
    GENERATE_POSTS_API_TOKEN: "p",
};
const output = "http://generate-posts:3000/api/v1/outputs/post-animation/xmas.md/video-1.mp4";
const link = "http://generation-mcp:3120/files/abc/video.mp4";
const cwd = process.cwd();
let root: string;

beforeAll(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "source-"));
    process.chdir(root);
    fs.mkdirSync("devices/primary/session/whatsapp", { recursive: true });
    fs.writeFileSync("devices/primary/pic.png", "png");
    fs.writeFileSync("devices/primary/session/whatsapp/Cookies", "secret");
    fs.mkdirSync("devices/other");
    fs.writeFileSync("devices/other/x.png", "other");
    fs.writeFileSync("devices/primary/big.bin", "");
    fs.truncateSync("devices/primary/big.bin", 64 * 1024 * 1024 + 1);
});
afterAll(() => {
    process.chdir(cwd);
    fs.rmSync(root, { recursive: true, force: true });
});

describe("loadSource", () => {
    it("reads a file of the device", async () => {
        const r = await loadSource(config, "pic.png", env);
        expect(r.name).toBe("pic.png");
        expect(Buffer.from(r.data).toString()).toBe("png");
    });

    it.each(["../other/x.png", "/etc/passwd", "session/whatsapp/Cookies", "/local/session/whatsapp/Cookies", "https://evil.example/files/a/b.png", "http://generation-mcp:3120/mcp",
        // only the outputs of generate-posts get its token
        "http://generate-posts:3000/api/v1/runs", "http://generate-posts:3000/api/v1/outputs/../runs", "http://generate-posts:3000/api/v1/outputs/%2e%2e/runs",
        "http://generate-posts:3000/files/a/b.png", "http://generation-mcp:3120/api/v1/outputs/a/b/c.png"])(
        "refuses %s",
        async (file) => {
            const fetcher = vi.fn();
            await expect(loadSource(config, file, env, fetcher as any)).rejects.toThrow();
            expect(fetcher).not.toHaveBeenCalled();
        },
    );

    it("gets a generation job file with the token", async () => {
        const fetcher = vi.fn(async () => new Response("mp4"));
        const r = await loadSource(config, link, env, fetcher as any);
        expect(r.name).toBe("video.mp4");
        expect(fetcher).toHaveBeenCalledWith(new URL(link), { headers: { Authorization: "Bearer t" }, redirect: "error" });
    });

    it("gets an output of generate-posts with its own token", async () => {
        const fetcher = vi.fn(async () => new Response("mp4"));
        const r = await loadSource(config, output, env, fetcher as any);
        expect(r.name).toBe("video-1.mp4");
        expect(fetcher).toHaveBeenCalledWith(new URL(output), { headers: { Authorization: "Bearer p" }, redirect: "error" });
    });

    it("refuses a link of a server that is not configured", async () => {
        const fetcher = vi.fn();
        await expect(loadSource(config, output, {}, fetcher as any)).rejects.toThrow(/Only file links/);
        expect(fetcher).not.toHaveBeenCalled();
    });

    it("refuses a file larger than 64 MB before it loads it", async () => {
        await expect(loadSource(config, "big.bin", env)).rejects.toThrow(/64 MB/);
        const body = vi.fn();
        const fetcher = vi.fn(async () => ({ ok: true, headers: new Headers({ "content-length": "99999999" }), arrayBuffer: body }));
        await expect(loadSource(config, link, env, fetcher as any)).rejects.toThrow(/64 MB/);
        expect(body).not.toHaveBeenCalled();
    });
});

describe("originOf", () => {
    it("names the place the request came from", async () => {
        expect(await originOf("device:primary:scheduled:daily:1")).toBe("scheduled task");
        expect(await originOf("device:primary:browser-ab12")).toBe("side panel");
        expect(await originOf("device:primary:agent:post-writer:browser-ab12")).toBe("side panel");
        // No client for this device in a test: the chat id is what there is.
        expect(await originOf("device:primary:123@lid")).toBe("123@lid");
    });
});
