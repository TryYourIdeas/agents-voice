/**
 * The HTML of a job list page, without what the server does not read. Runs inside the page
 * (chrome.scripting.executeScript), so it must be self-contained.
 */
export function captureJobPage(maxChars: number): string {
    const copy = document.documentElement.cloneNode(true) as HTMLElement;
    copy.querySelectorAll("script, style, svg, noscript, iframe, img, template").forEach((element) => element.remove());
    const comments = document.createTreeWalker(copy, NodeFilter.SHOW_COMMENT);
    const found: Node[] = [];
    while (comments.nextNode()) found.push(comments.currentNode);
    found.forEach((comment) => comment.parentNode?.removeChild(comment));
    return copy.outerHTML.slice(0, maxChars);
}

export const MAX_JOB_PAGE_CHARS = 1_500_000;
