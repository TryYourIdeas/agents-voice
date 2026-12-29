import { captureJobPage, MAX_JOB_PAGE_CHARS } from "../utils/jobPageCapture.ts";
import type { PageSnapshot } from "../utils/pageArchive.ts";
import { scanForm, type FormSnapshot } from "../utils/formScan.ts";
import { fillFields, type FieldFill } from "../utils/formFill.ts";
import { cancelPick, pickField } from "../utils/fieldPick.ts";
import { fieldIdentity } from "../utils/fieldIdentity.ts";

export interface PageContext {
    type: "selection" | "page";
    text: string;
    url: string;
}

async function getActiveTab(): Promise<chrome.tabs.Tab> {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) {
        throw new Error("No active tab found");
    }
    return tab;
}

async function extractFromActiveTab(type: PageContext["type"], func: () => string): Promise<PageContext> {
    const tab = await getActiveTab();
    const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: tab.id! },
        func,
    });
    return { type, text: result ?? "", url: tab.url ?? "" };
}

export function grabSelection(): Promise<PageContext> {
    return extractFromActiveTab("selection", () => window.getSelection()?.toString() ?? "");
}

export function grabPageText(): Promise<PageContext> {
    return extractFromActiveTab("page", () => document.body.innerText);
}

/** The rendered HTML of the active tab, for saving the page to a file. */
export async function grabPageHtml(): Promise<PageSnapshot> {
    const tab = await getActiveTab();
    const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: tab.id! },
        // Runs inside the page, so it must be self-contained.
        func: () => {
            const copy = document.documentElement.cloneNode(true) as HTMLElement;
            const copies = copy.querySelectorAll("img");
            // `currentSrc` is the file the browser actually picked from srcset/<picture>.
            document.querySelectorAll("img").forEach((img, i) => {
                if (img.currentSrc && !img.currentSrc.startsWith("data:")) {
                    copies[i]?.setAttribute("src", img.currentSrc);
                    copies[i]?.removeAttribute("data-src");
                }
            });
            return copy.outerHTML;
        },
    });
    return { html: result ?? "", url: tab.url ?? "", title: tab.title ?? "" };
}

// The server takes 2 MB; the agent reads much less (MAX_FORM_HTML_CHARS).
const MAX_PAGE_HTML_CHARS = 500_000;

export interface TabForm extends FormSnapshot {
    tabId: number;
    url: string;
    title: string;
}

async function scanTab(tab: chrome.tabs.Tab): Promise<TabForm> {
    const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: tab.id! },
        func: scanForm,
        args: [MAX_PAGE_HTML_CHARS],
    });
    if (!result) throw new Error("Could not read the page");
    return { ...result, tabId: tab.id!, url: tab.url ?? "", title: tab.title ?? "" };
}

/** The form fields and trimmed HTML of the active tab. */
export async function scanActiveForm(): Promise<TabForm> {
    return scanTab(await getActiveTab());
}

/** The same for the tab a field was picked on, even if another one is active now. */
export async function scanPickedField(tabId: number): Promise<TabForm> {
    return scanTab(await chrome.tabs.get(tabId));
}

/** The job list on the active tab, for a new job watch. */
export async function grabJobPage(): Promise<{ url: string; title: string; html: string; baseUrl?: string }> {
    const tab = await getActiveTab();
    const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: tab.id! },
        func: captureJobPage,
        args: [MAX_JOB_PAGE_CHARS],
    });
    return { url: tab.url ?? "", title: tab.title ?? "", html: result?.html ?? "", baseUrl: result?.baseUrl };
}

export async function activeTabId(): Promise<number> {
    return (await getActiveTab()).id!;
}

/** Waits for the user to click a field on the page; false when they give up. */
export async function pickTabField(tabId: number): Promise<boolean> {
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId }, func: pickField });
    return result ?? false;
}

export async function cancelTabPick(tabId: number): Promise<void> {
    await chrome.scripting.executeScript({ target: { tabId }, func: cancelPick });
}

/** Fills the tab that was scanned, even if another one is active now. */
export async function fillTabFields(tabId: number, fills: FieldFill[]): Promise<string[]> {
    const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId },
        func: fillFields,
        args: [fills],
    });
    return result ?? fills.map((fill) => fill.fieldId);
}

export async function readFieldIdentity(tabId: number, ids: string[]): Promise<string> {
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId }, func: fieldIdentity, args: [ids] });
    return result ?? "";
}
