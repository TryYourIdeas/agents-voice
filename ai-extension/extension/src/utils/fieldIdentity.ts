/**
 * What the page says about the fields: where they are and what they ask. A page
 * can reuse a tagged element for another question, so this is compared before
 * filling. Injected with chrome.scripting, so it must be self-contained.
 */
export function fieldIdentity(ids: string[]): string {
    const clean = (text: string | null | undefined) => (text ?? "").replace(/\s+/g, " ").trim();
    // Without what the user types or picks, which must not change the identity.
    const textOf = (element: Element) => {
        const copy = element.cloneNode(true) as Element;
        copy
            .querySelectorAll("textarea, select, script, style, [contenteditable], [role=textbox]")
            .forEach((child) => child.remove());
        return clean(copy.textContent);
    };

    const describe = (id: string) => {
        const element = document.querySelector(`[data-ai-field="${id.replace(/[^\w-]/g, "")}"]`);
        if (!element) return null;
        const named = ["id", "name", "aria-label", "placeholder"].map((name) => element.getAttribute(name));
        const labels = [...((element as HTMLInputElement).labels ?? [])].map(textOf);
        const labelledBy = (element.getAttribute("aria-labelledby") ?? "")
            .split(/\s+/)
            .map((other) => clean(document.getElementById(other)?.textContent));
        const legend = clean(element.closest("fieldset")?.querySelector("legend")?.textContent);
        let around = "";
        if (![...labels, ...labelledBy, legend, element.getAttribute("aria-label")].some(Boolean)) {
            // The question is then plain text near the field. Digits change with character counters.
            for (let holder = element.parentElement; holder && !around; holder = holder.parentElement) {
                around = textOf(holder).replace(/\d+/g, "").slice(-200);
            }
        }
        return [element.tagName, ...named, ...labels, ...labelledBy, legend, around];
    };

    return JSON.stringify([location.href.split("#")[0], ids.map(describe)]);
}
