import { ref, type Ref } from "vue";
import type { ChatMessage } from "./useChat.ts";
import { grabJobPage } from "./usePageContext.ts";
import { postJson } from "../utils/knowledgeApi.ts";

export interface JobWatchSummary {
    id: number;
    url: string;
    title: string;
    failures: number;
}

interface JobPosting {
    title: string;
    url: string;
    publishDate?: string;
    salaryRange?: string;
    jobType?: string;
}

function describeJobs(jobs: JobPosting[]): string {
    const lines = jobs.map((job) => {
        const values = [job.jobType, job.salaryRange, job.publishDate].filter(Boolean).join(", ");
        return `- ${job.title}${values ? ` (${values})` : ""} ${job.url}`;
    });
    return [`Watching this page each day. ${jobs.length} ${jobs.length === 1 ? "job" : "jobs"} now:`, ...lines].join("\n");
}

/** The job watches of the panel: "Get Recent Jobs" and the list of watched pages. */
export function useRecentJobs(serverUrl: string, messages: Ref<ChatMessage[]>) {
    const watches = ref<JobWatchSummary[]>([]);
    const isBusy = ref(false);
    // Job titles come from a web page, so they are shown as written.
    const say = (text: string) => messages.value.push({ role: "agent", text, plain: true });

    async function refresh() {
        try {
            const res = await fetch(`${serverUrl}/api/jobs/watches`);
            const data = await res.json();
            watches.value = data.watches ?? [];
        } catch {
            /* the chat itself reports connection problems */
        }
    }

    async function watchPage() {
        if (isBusy.value) return;
        isBusy.value = true;
        try {
            const { jobs } = await postJson<{ jobs: JobPosting[] }>(`${serverUrl}/api/jobs/watches`, await grabJobPage());
            say(describeJobs(jobs));
            await refresh();
        } catch (error) {
            say(`Could not watch this page: ${error instanceof Error ? error.message : String(error)}`);
        } finally {
            isBusy.value = false;
        }
    }

    async function stopWatch(id: number) {
        try {
            await fetch(`${serverUrl}/api/jobs/watches/${id}`, { method: "DELETE" });
        } catch (error) {
            say(`Could not stop the watch: ${error instanceof Error ? error.message : String(error)}`);
        }
        await refresh();
    }

    return { watches, isBusy, refresh, watchPage, stopWatch };
}
