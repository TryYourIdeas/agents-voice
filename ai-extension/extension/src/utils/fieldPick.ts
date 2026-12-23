/**
 * Waits for the user to click a form field and marks it with data-ai-pick.
 * Resolves false when the user gives up. Injected into the page with
 * chrome.scripting, so it must not use anything declared outside itself.
 */
export function pickField(): Promise<boolean> {
    const CANCEL = "ai-extension:cancel-pick";
    // The same elements scanForm can fill.
    const selector =
        "input, textarea, select, [role=radio], [role=checkbox], [role=textbox], [contenteditable=''], [contenteditable=true]";
    const excluded = ["password", "file", "hidden", "submit", "button", "reset", "image", "search", "range", "color"];

    const fieldAt = (target: EventTarget | null): HTMLElement | null => {
        if (!(target instanceof Element)) return null;
        const field =
            target.closest<HTMLElement>(selector) ??
            (target.closest("label")?.control as HTMLElement | null | undefined) ??
            null;
        if (!field?.matches(selector)) return null;
        return field instanceof HTMLInputElement && excluded.includes(field.type) ? null : field;
    };

    // A second pick replaces the first.
    document.dispatchEvent(new Event(CANCEL));
    document.querySelectorAll("[data-ai-pick]").forEach((element) => element.removeAttribute("data-ai-pick"));

    return new Promise((resolve) => {
        const listening = new AbortController();
        let outlined: { element: HTMLElement; outline: string } | undefined;

        const unoutline = () => {
            if (outlined) outlined.element.style.outline = outlined.outline;
            outlined = undefined;
        };
        const finish = (picked: boolean) => {
            unoutline();
            listening.abort();
            resolve(picked);
        };
        const listen = (type: string, handle: (event: Event) => void) =>
            document.addEventListener(type, handle, { capture: true, signal: listening.signal });

        // Custom widgets act on mousedown, so the whole press is stopped, not only the click.
        for (const type of ["pointerdown", "mousedown", "mouseup", "click"]) {
            listen(type, (event) => {
                const field = fieldAt(event.target);
                if (!field) return;
                event.preventDefault();
                event.stopImmediatePropagation();
                if (type !== "click") return;
                field.setAttribute("data-ai-pick", "");
                finish(true);
            });
        }
        listen("mouseover", (event) => {
            const field = fieldAt(event.target);
            if (!field || field === outlined?.element) return;
            unoutline();
            outlined = { element: field, outline: field.style.outline };
            field.style.outline = "2px solid #2563eb";
        });
        listen("mouseout", unoutline);
        listen("keydown", (event) => {
            if ((event as KeyboardEvent).key !== "Escape") return;
            event.preventDefault();
            finish(false);
        });
        listen(CANCEL, () => finish(false));
    });
}

/** Ends a pick in progress. Injected like pickField. */
export function cancelPick(): void {
    document.dispatchEvent(new Event("ai-extension:cancel-pick"));
}
