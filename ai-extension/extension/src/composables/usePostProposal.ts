import { onScopeDispose, ref, type Ref } from "vue";
import { threadId, type ChatMessage } from "./useChat.ts";
import { postJson } from "../utils/knowledgeApi.ts";

/** A post the agent proposed. Nothing runs until the user confirms it. */
export interface PostProposal {
    id: string;
    name: string;
    prompt: string;
    animated: boolean;
    publish: boolean;
}

export interface PostRun {
    name: string;
    animated: boolean;
    status: "running" | "succeeded" | "failed";
    progress?: { index: number; total: number; label: string | null; detail?: string };
    result?: { title?: string; slug?: string; published: boolean; files: { name: string; url: string }[]; error?: string };
}

const POLL_MS = 5000;

/** The text the chat shows when a run ends. */
export function describeRun(run: PostRun): string {
    if (run.status === "failed") return `The post "${run.name}" failed: ${run.result?.error ?? "unknown error"}`;
    const r = run.result;
    return [
        `The ${run.animated ? "animated " : ""}post "${r?.title ?? run.name}" is ready.`,
        r?.slug ? `Slug: ${r.slug}` : "",
        run.animated ? "Animations are never published." : `Published as a draft: ${r?.published ? "yes" : "no"}`,
        r?.files.length ? `Files: ${r.files.map((f) => f.name).join(", ")}` : "",
    ]
        .filter(Boolean)
        .join("\n");
}

/**
 * The confirmation gate for starting a post from the panel. The agent only proposes (the server holds the
 * proposal); the pipeline starts when the user presses Confirm, which sends the proposal's id.
 */
export function usePostProposal(serverUrl: string, messages: Ref<ChatMessage[]>) {
    const proposal = ref<PostProposal | undefined>(undefined);
    const run = ref<PostRun | undefined>(undefined);
    const isBusy = ref(false);
    let timer: ReturnType<typeof setTimeout> | undefined;

    const say = (text: string) => messages.value.push({ role: "agent", text, plain: true });

    function stopPolling() {
        if (timer) clearTimeout(timer);
        timer = undefined;
    }

    function finishIfDone() {
        if (!run.value || run.value.status === "running") return false;
        say(describeRun(run.value));
        run.value = undefined;
        return true;
    }

    async function poll() {
        timer = undefined;
        await refresh();
        if (run.value?.status === "running") timer = setTimeout(poll, POLL_MS);
    }

    /** Reads what the server holds for this conversation. A failure leaves the panel as it was. */
    async function refresh() {
        try {
            const state = await postJson<{ proposal?: PostProposal; run?: PostRun }>(`${serverUrl}/api/post/state`, { threadId });
            proposal.value = state.proposal;
            run.value = state.run;
            if (run.value?.status === "running") {
                if (!timer) timer = setTimeout(poll, POLL_MS);
            } else {
                stopPolling();
                finishIfDone();
            }
        } catch {
            /* the chat itself reports connection problems */
        }
    }

    async function confirm(publish: boolean) {
        const current = proposal.value;
        if (!current || isBusy.value) return;
        isBusy.value = true;
        try {
            const data = await postJson<{ run: PostRun }>(`${serverUrl}/api/post/confirm`, {
                threadId,
                proposalId: current.id,
                publish: current.animated ? undefined : publish,
            });
            proposal.value = undefined;
            run.value = data.run;
            say(`Started "${current.name}". ${current.animated ? "Animations take 10+ minutes. " : ""}I'll report here when it ends.`);
            stopPolling();
            timer = setTimeout(poll, POLL_MS);
        } catch (error) {
            proposal.value = undefined;
            say(`Could not start the post: ${error instanceof Error ? error.message : String(error)}`);
        } finally {
            isBusy.value = false;
        }
    }

    async function discard() {
        const current = proposal.value;
        if (!current) return;
        proposal.value = undefined;
        try {
            await fetch(`${serverUrl}/api/post/discard`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ threadId, proposalId: current.id }),
            });
        } catch {
            /* the proposal expires by itself */
        }
    }

    onScopeDispose(stopPolling);

    return { proposal, run, isBusy, refresh, confirm, discard };
}
