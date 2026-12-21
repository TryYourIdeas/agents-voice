// lib/post-runs.ts
//
// The runs of the generate-posts pipeline that a confirmed proposal started (see lib/pending-post.ts), one per
// chat, so the Chrome side panel can show progress while it polls. The pipeline itself accepts one run at a time
// (generate-posts-api.ts refuses while anything is queued), so a second start is refused here with a clear message.
// In memory only.

import { generatePost as defaultGeneratePost, type GeneratePostResult, type RunProgress } from "./generate-posts-api.ts";
import type { PostProposal } from "./pending-post.ts";

export interface PostRun {
    name: string;
    animated: boolean;
    status: "running" | "succeeded" | "failed";
    progress?: Pick<RunProgress, "index" | "total" | "label" | "detail">;
    /** Present once the run ended. */
    result?: { title?: string; slug?: string; published: boolean; files: { name: string; url: string }[]; error?: string };
}

type Generate = typeof defaultGeneratePost;

const runs = new Map<string, PostRun>();

export function isPostRunning(): boolean {
    return [...runs.values()].some((r) => r.status === "running");
}

export function getPostRun(key: string): PostRun | undefined {
    return runs.get(key);
}

const errorOf = (r: GeneratePostResult) => r.logTail.trim().split("\n").slice(-3).join("\n") || "The pipeline failed.";

/** Starts the run in the background; the caller polls getPostRun. Throws if another run is going. */
export function startPostRun(key: string, proposal: PostProposal, generate: Generate = defaultGeneratePost): PostRun {
    if (isPostRunning()) throw new Error("A post is already being generated; wait for it to finish.");
    const run: PostRun = { name: proposal.name, animated: proposal.animated, status: "running" };
    runs.set(key, run);
    generate({
        name: proposal.name,
        prompt: proposal.prompt,
        publish: proposal.publish,
        animated: proposal.animated,
        onProgress: (p) => {
            if (p) run.progress = { index: p.index, total: p.total, label: p.label, detail: p.detail };
        },
    }).then(
        (r) => {
            run.status = r.ok ? "succeeded" : "failed";
            run.result = { title: r.title, slug: r.slug, published: r.published, files: r.files, ...(r.ok ? {} : { error: errorOf(r) }) };
        },
        (err: Error) => {
            run.status = "failed";
            run.result = { published: false, files: [], error: err.message };
        },
    );
    return run;
}

export function resetPostRuns(): void {
    runs.clear();
}
