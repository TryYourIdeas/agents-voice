// The daily check of the watched job pages. The server says which are due; the pages are opened here because
// only the browser runs their scripts and has the user's session.
import { captureJobPage, MAX_JOB_PAGE_CHARS } from "../utils/jobPageCapture.ts";
import { postJson } from "../utils/knowledgeApi.ts";

const ALARM = "job-checks";
const ALARM_MINUTES = 30;
const WAIT_MS = 30_000;
const STEP_MS = 500;
/** After the first item shows, the others and their text get this long. */
const SETTLE_MS = 2000;

interface Watch {
    id: number;
    url: string;
    itemSelector: string;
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
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId }, func: func as any, args });
    return result as R;
}

async function readPage({ url, itemSelector }: Watch): Promise<{ html: string } | { error: string }> {
    let tabId: number | undefined;
    try {
        tabId = (await chrome.tabs.create({ url, active: false })).id!;
        const id = tabId;
        if (!(await waitFor(async () => (await chrome.tabs.get(id)).status === "complete"))) {
            throw new Error("The tab did not load.");
        }
        // A list drawn by scripts appears after the load. With no item, the server still gets the page.
        if (await waitFor(() => inPage(id, (selector: string) => document.querySelector(selector) !== null, [itemSelector]))) {
            await sleep(SETTLE_MS);
        }
        return { html: await inPage(id, captureJobPage, [MAX_JOB_PAGE_CHARS]) };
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
