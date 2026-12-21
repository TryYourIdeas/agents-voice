import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { generatePost } from "./generate-posts-api.ts";

type Handler = (url: URL, init: RequestInit) => { status?: number; body?: unknown };
let calls: { path: string; method: string; auth: string | null; body?: any }[];

function mockFetch(handler: Handler) {
  vi.stubGlobal("fetch", async (input: string, init: RequestInit = {}) => {
    const url = new URL(input);
    calls.push({
      path: url.pathname + url.search,
      method: init.method ?? "GET",
      auth: (init.headers as Record<string, string>)?.authorization ?? null,
      body: init.body ? JSON.parse(init.body as string) : undefined,
    });
    const { status = 200, body } = handler(url, init);
    return new Response(status === 204 ? null : JSON.stringify(body), { status });
  });
}

beforeEach(() => {
  calls = [];
  process.env.GENERATE_POSTS_URL = "http://gp:3000/";
  process.env.GENERATE_POSTS_API_TOKEN = "tok";
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.GENERATE_POSTS_URL;
  delete process.env.GENERATE_POSTS_API_TOKEN;
});

const run = (status: string, extra: object = {}) => ({ id: "1", name: "topic", status, lines: [], outputs: [], ...extra });

describe("generatePost", () => {
  it("queues, polls until done and returns title, slug, publish status and file URLs", async () => {
    let polls = 0;
    mockFetch((url, init) => {
      if (url.pathname === "/api/v1/queue") return { body: { pending: [], interrupted: [] } };
      if (url.pathname === "/api/v1/runs") return { body: run("running") };
      if (url.pathname === "/api/v1/runs/current") {
        return { body: ++polls < 2 ? run("running") : run("succeeded", { lines: ["Published article (draft): topic-1"], outputs: [{ dir: "topic", files: ["post.md", "metadata.json", "image.png"] }] }) };
      }
      if (url.pathname === "/api/v1/outputs/post-image/topic/metadata.json") return { body: { title: "T", slug: "topic-1" } };
      throw new Error(`unexpected ${url.pathname}`);
    });
    const r = await generatePost({ name: "My Topic!", prompt: " write it ", publish: true, pollMs: 1 });
    expect(r).toMatchObject({ ok: true, published: true, title: "T", slug: "topic-1" });
    expect(r.files.map((f) => f.url)).toContain("http://gp:3000/api/v1/outputs/post-image/topic/image.png");
    expect(calls.every((c) => c.auth === "Bearer tok")).toBe(true);
    expect(calls.find((c) => c.method === "POST")!.body).toEqual({ type: "post-image", name: "my-topic", prompt: "write it", options: { noPost: false } });
  });

  it("uses the post-animation type, reads its files and never reports a publish", async () => {
    mockFetch((url) => {
      if (url.pathname === "/api/v1/queue") return { body: { pending: [], interrupted: [] } };
      if (url.pathname === "/api/v1/runs") return { body: run("succeeded", { lines: ["Published article (draft): x"], outputs: [{ dir: "topic", files: ["post.md", "video-1.mp4"] }] }) };
      throw new Error(`unexpected ${url.pathname}`);
    });
    const r = await generatePost({ name: "topic", prompt: "p", publish: true, animated: true });
    expect(calls.find((c) => c.method === "POST")!.body.type).toBe("post-animation");
    expect(r.published).toBe(false);
    expect(r.files.map((f) => f.url)).toContain("http://gp:3000/api/v1/outputs/post-animation/topic/video-1.mp4");
  });

  it("sends noPost when not publishing and reports failure", async () => {
    mockFetch((url) => {
      if (url.pathname === "/api/v1/queue") return { body: { pending: [], interrupted: [] } };
      if (url.pathname === "/api/v1/runs") return { body: run("failed", { lines: ["Error: boom"] }) };
      throw new Error("no polling expected");
    });
    const r = await generatePost({ name: "t", prompt: "p", publish: false });
    expect(r).toMatchObject({ ok: false, published: false });
    expect(r.logTail).toContain("boom");
    expect(calls.find((c) => c.method === "POST")!.body.options.noPost).toBe(true);
  });

  it("refuses while other prompts wait, and never starts a run", async () => {
    mockFetch(() => ({ body: { pending: ["old"], interrupted: [] } }));
    await expect(generatePost({ name: "t", prompt: "p", publish: true })).rejects.toThrow(/old/);
    expect(calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("surfaces API errors such as 401 and 409", async () => {
    mockFetch((url) => url.pathname === "/api/v1/queue" ? { body: { pending: [], interrupted: [] } } : { status: 409, body: { statusMessage: "A run is already in progress" } });
    await expect(generatePost({ name: "t", prompt: "p", publish: true })).rejects.toThrow(/409.*already in progress/);
  });

  it("validates input and configuration", async () => {
    await expect(generatePost({ name: "t", prompt: "  ", publish: true })).rejects.toThrow(/empty/);
    await expect(generatePost({ name: "!!!", prompt: "p", publish: true })).rejects.toThrow(/Invalid name/);
    delete process.env.GENERATE_POSTS_API_TOKEN;
    await expect(generatePost({ name: "t", prompt: "p", publish: true })).rejects.toThrow(/GENERATE_POSTS_API_TOKEN/);
  });
});
