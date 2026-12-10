import type { PageSnapshot } from "../utils/pageArchive.ts";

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
