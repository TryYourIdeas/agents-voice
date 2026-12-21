// HTTP client for the generate-posts UI's token-protected API (/api/v1/*), which runs the
// post-with-image pipeline (write post -> humanize -> metadata -> image -> publish as a DRAFT).
// Replaces the file-system bridge in generate-posts.ts when GENERATE_POSTS_URL is set.
import { slugify } from "./generate-posts.ts";

export const MAX_PROMPT_CHARS = 20_000;
const NAME_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const TYPES = { image: "post-image", animation: "post-animation" } as const;
const LOG_TAIL_CHARS = 3000;

/** Server-computed progress of a run (see generate-posts ui/server/utils/run-request.ts). */
export interface RunProgress {
  /** 1-based position of the active step, among `total`. */
  index: number;
  total: number;
  label: string | null;
  /** e.g. "900/1686 frames" while rendering. */
  detail?: string;
  percent: number;
}

interface ApiRun {
  id: string;
  name: string;
  status: "running" | "succeeded" | "failed" | "idle";
  lines: string[];
  outputs: { dir: string; files: string[] }[];
  progress?: RunProgress;
}

/**
 * Turns the stream of progress snapshots into a few chat-friendly messages: one when a step starts, plus one
 * each time a step's detail (e.g. rendered frames) passes another quarter, so a long render is not silent
 * but also does not flood the chat.
 */
export function createProgressReporter(send: (text: string) => void) {
  let lastStep = "";
  let lastQuarter = -1;
  return (p: RunProgress | undefined) => {
    if (!p?.label) return;
    const step = `${p.index}/${p.label}`;
    const frames = p.detail?.match(/^(\d+)\/(\d+)/);
    const quarter = frames ? Math.floor((Number(frames[1]) / Number(frames[2])) * 4) : -1;
    if (step !== lastStep) {
      lastStep = step;
      lastQuarter = quarter;
      send(`Step ${p.index}/${p.total}: ${p.label}${p.detail ? ` (${p.detail})` : ""}`);
    } else if (quarter > lastQuarter) {
      lastQuarter = quarter;
      send(`Step ${p.index}/${p.total}: ${p.label} (${p.detail})`);
    }
  };
}

export interface GeneratePostResult {
  ok: boolean;
  published: boolean;
  title?: string;
  slug?: string;
  /** Absolute URLs of the generated files (post, metadata, image, ...). */
  files: { name: string; url: string }[];
  logTail: string;
}

function config() {
  const base = process.env.GENERATE_POSTS_URL?.replace(/\/+$/, "");
  const token = process.env.GENERATE_POSTS_API_TOKEN;
  if (!base) throw new Error("GENERATE_POSTS_URL is not set (e.g. http://generate-posts:3000).");
  if (!token) throw new Error("GENERATE_POSTS_API_TOKEN is not set.");
  return { base, token };
}

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { base, token } = config();
  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...init.headers },
  });
  if (res.status === 204) return null as T;
  if (!res.ok) {
    let msg = res.statusText;
    try { msg = (await res.json() as any).statusMessage ?? (await res.clone().text()); } catch { /* keep statusText */ }
    throw new Error(`generate-posts API ${res.status}: ${msg}`);
  }
  return (await res.json()) as T;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Starts a post-with-image (or post-with-animation) run on the generate-posts server and waits for it to finish.
 * Refuses when anything else is queued or running (the pipeline would process it too).
 */
export async function generatePost(opts: {
  name: string;
  prompt: string;
  publish: boolean;
  /** Generate a narrated animation (post-with-animation.js) instead of an image. It is never published. */
  animated?: boolean;
  /** Called with each progress snapshot while polling (and once after the run starts). */
  onProgress?: (progress: RunProgress | undefined) => void;
  pollMs?: number;
  timeoutMs?: number;
}): Promise<GeneratePostResult> {
  const TYPE = opts.animated ? TYPES.animation : TYPES.image;
  const name = slugify(opts.name);
  if (!NAME_RE.test(name)) throw new Error("Invalid name: use a few words, e.g. 'index-md-hub-pattern'.");
  const prompt = opts.prompt.trim();
  if (!prompt) throw new Error("The prompt is empty.");
  if (prompt.length > MAX_PROMPT_CHARS) throw new Error(`The prompt is too long (max ${MAX_PROMPT_CHARS} characters).`);

  const queue = await api<{ pending: string[]; interrupted: string[] }>(`/api/v1/queue?type=${TYPE}`);
  const others = [...queue.pending, ...queue.interrupted];
  if (others.length) {
    throw new Error(
      `Other prompts are already waiting in generate-posts (${others.join(", ")}); the pipeline would process them too. Ask the user to clear or run them first.`,
    );
  }

  const started = await api<ApiRun>("/api/v1/runs", {
    method: "POST",
    body: JSON.stringify({ type: TYPE, name, prompt, options: { noPost: !opts.publish } }),
  });

  const deadline = Date.now() + (opts.timeoutMs ?? (Number(process.env.GENERATE_POSTS_TIMEOUT_MS) || 25 * 60_000));
  let run: ApiRun = started;
  opts.onProgress?.(run.progress);
  while (run.status === "running") {
    if (Date.now() > deadline) throw new Error("Timed out waiting for generate-posts; the run may still be going on the server.");
    await sleep(opts.pollMs ?? 5000);
    const current = await api<ApiRun | null>("/api/v1/runs/current");
    if (!current || current.id !== started.id) throw new Error("The generate-posts run was replaced or lost (server restarted?).");
    run = current;
    opts.onProgress?.(run.progress);
  }

  const { base } = config();
  const out = run.outputs.find((o) => o.dir === name) ?? run.outputs[0];
  const files = (out?.files ?? []).map((f) => ({
    name: f,
    url: `${base}/api/v1/outputs/${TYPE}/${encodeURIComponent(out!.dir)}/${encodeURIComponent(f)}`,
  }));

  let title: string | undefined;
  let slug: string | undefined;
  const meta = files.find((f) => f.name === "metadata.json");
  if (meta) {
    try {
      const m = await api<{ title?: string; slug?: string }>(new URL(meta.url).pathname);
      title = m.title;
      slug = m.slug;
    } catch { /* no usable metadata */ }
  }

  const log = run.lines.join("\n");
  return {
    ok: run.status === "succeeded",
    published: run.status === "succeeded" && !opts.animated && opts.publish && /Published article \(draft\)/.test(log),
    title,
    slug,
    files,
    logTail: log.slice(-LOG_TAIL_CHARS),
  };
}
