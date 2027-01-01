import { beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { useRecentJobs } from "./useRecentJobs.ts";
import type { ChatMessage } from "./useChat.ts";

vi.mock("./usePageContext.ts", () => ({
    grabJobPage: vi.fn(async () => ({ url: "https://a.example/list", title: "A jobs", html: "<ul></ul>" })),
}));

const watch = { id: 1, url: "https://a.example/list", title: "A jobs", failures: 0 };
const jobs = [{ title: "Dev", url: "https://a.example/j/1", jobType: "remote", salaryRange: "10k" }];
const fetchMock = vi.fn();
const answer = (body: unknown, ok = true) => ({ ok, status: ok ? 200 : 422, json: async () => body });
let messages = ref<ChatMessage[]>([]);

beforeEach(() => {
    messages = ref<ChatMessage[]>([]);
    fetchMock.mockReset().mockImplementation(async (_url, init) => {
        if (init?.method === "POST") return answer({ watch, jobs });
        return answer({ watches: [watch] });
    });
    vi.stubGlobal("fetch", fetchMock);
});

describe("useRecentJobs", () => {
    it("watches the page and shows the jobs it found", async () => {
        const recent = useRecentJobs("http://server", messages);
        await recent.watchPage();
        expect(messages.value.at(-1)).toEqual({
            role: "agent",
            plain: true,
            text: "Watching this page each day. 1 job now:\n- Dev (remote, 10k) https://a.example/j/1",
        });
        expect(recent.watches.value).toEqual([watch]);
        expect(recent.isBusy.value).toBe(false);
    });

    it("shows why a page cannot be watched", async () => {
        fetchMock.mockImplementation(async () => answer({ error: "The recipe found no job." }, false));
        await useRecentJobs("http://server", messages).watchPage();
        expect(messages.value.at(-1)!.text).toBe("Could not watch this page: The recipe found no job.");
    });

    it("stops a watch and reads the list again", async () => {
        const recent = useRecentJobs("http://server", messages);
        await recent.stopWatch(1);
        expect(fetchMock).toHaveBeenCalledWith("http://server/api/jobs/watches/1", { method: "DELETE" });
        expect(recent.watches.value).toEqual([watch]);
    });
});
