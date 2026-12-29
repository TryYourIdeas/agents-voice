// The daily check of the watched job pages. The server says which are due; the pages are opened here because
// only the browser runs their scripts and has the user's session.
import { captureJobPage, countReadyJobs, MAX_JOB_PAGE_CHARS } from "../utils/jobPageCapture.ts";
import { postJson } from "../utils/knowledgeApi.ts";

const ALARM = "job-checks";
const ALARM_MINUTES = 30;
const WAIT_MS = 30_000;
const STEP_MS = 500;
/** The number of ready jobs must stay the same for this long. */
const SETTLE_MS = 2000;

interface Watch {
    id: number;
    url: string;
    itemSelector: string;
    titleSelector: string;
    linkSelector: string;
    due: boolean;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function waitFor(condition: () => Promise<boolean>): Promise<boolean> {
    const end = Date.now() + WAIT_MS;
    while (!(await condition())) {
        if (Date.now() >= end) return false;
        await sleep(STEP_MS);
    }
    return true;
}

async function inPage<A extends unknown[], R>(tabId: number, func: (...args: A) => R, args: A): Promise<R> {
    // injectImmediately: a page whose load never ends must be readable too.
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId }, func: func as any, args, injectImmediately: true });
    return result as R;
}

/** True when jobs are there and their number stopped changing. */
function jobsSettled(tabId: number, { itemSelector, titleSelector, linkSelector }: Watch): Promise<boolean> {
    let count = 0;
    let since = 0;
    return waitFor(async () => {
        const now = await inPage(tabId, countReadyJobs, [itemSelector, titleSelector, linkSelector]);
        if (now !== count) [count, since] = [now, Date.now()];
        return count > 0 && Date.now() - since >= SETTLE_MS;
    });
}

async function readPage(watch: Watch): Promise<{ html: string; baseUrl: string } | { error: string }> {
    let tabId: number | undefined;
    try {
        tabId = (await chrome.tabs.create({ url: watch.url, active: false })).id!;
        const id = tabId;
        const loaded = await waitFor(async () => (await chrome.tabs.get(id)).status === "complete");
        // A list drawn by scripts appears after the load. With no job, the server still gets a loaded page.
        const settled = await jobsSettled(id, watch);
        if (!loaded && !settled) throw new Error("The tab did not load.");
        return await inPage(id, captureJobPage, [MAX_JOB_PAGE_CHARS]);
    } catch (error) {
        return { error: error instanceof Error ? error.message : String(error) };
    } finally {
        if (tabId !== undefined) await chrome.tabs.remove(tabId).catch(() => {}); // the user can have closed it
    }
}

let running = false;

export async function runDueChecks(serverUrl: string): Promise<void> {
    if (running) return;
    running = true;
    try {
        const res = await fetch(`${serverUrl}/api/jobs/watches`);
        if (!res.ok) throw new Error(`The server answered ${res.status}`);
        const { watches } = (await res.json()) as { watches: Watch[] };
        for (const watch of watches.filter((w) => w.due)) {
            await postJson(`${serverUrl}/api/jobs/watches/${watch.id}/check`, await readPage(watch)).catch((error) =>
                console.warn(`[ai-extension] check of ${watch.url} not recorded:`, String(error))
            );
        }
    } catch (error) {
        // The server is not running: the next alarm tries again.
        console.warn("[ai-extension] job checks not run:", String(error));
    } finally {
        running = false;
    }
}

export function registerJobChecks(serverUrl: string): void {
    chrome.alarms.onAlarm.addListener((alarm) => {
        if (alarm.name === ALARM) void runDueChecks(serverUrl);
    });
    chrome.runtime.onStartup.addListener(() => void runDueChecks(serverUrl));
    void chrome.alarms.get(ALARM).then((alarm) => {
        if (!alarm) chrome.alarms.create(ALARM, { periodInMinutes: ALARM_MINUTES });
    });
}
