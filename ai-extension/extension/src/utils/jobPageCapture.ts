/**
 * The HTML of a job list page, without what the server does not read. Runs inside the page
 * (chrome.scripting.executeScript), so it must be self-contained.
 */
export function captureJobPage(maxChars: number): { html: string; baseUrl: string } {
    const copy = document.documentElement.cloneNode(true) as HTMLElement;
    copy.querySelectorAll("script, style, svg, noscript, iframe, img, template").forEach((element) => element.remove());
    const comments = document.createTreeWalker(copy, NodeFilter.SHOW_COMMENT);
    const found: Node[] = [];
    while (comments.nextNode()) found.push(comments.currentNode);
    found.forEach((comment) => comment.parentNode?.removeChild(comment));
    // Links are relative to this, which a redirect or a <base> tag can make differ from the watched address.
    return { html: copy.outerHTML.slice(0, maxChars), baseUrl: document.baseURI };
}

export const MAX_JOB_PAGE_CHARS = 1_500_000;

/**
 * How many items have a title and a link. Placeholders that a site shows while it loads have the item's class
 * but no text. Runs inside the page, so it must be self-contained.
 */
export function countReadyJobs(item: string, title: string, link: string): number {
    try {
        return [...document.querySelectorAll(item)].filter((element) => {
            const part = (selector: string) => (element.matches(selector) ? element : element.querySelector(selector));
            return Boolean(part(title)?.textContent?.trim() && part(link)?.getAttribute("href"));
        }).length;
    } catch {
        return 0; // a selector that only the server can read
    }
}
