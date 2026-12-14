export interface FieldFill {
    fieldId: string;
    value: string;
}

/**
 * Fills the fields tagged by scanForm and returns the ids it could not fill.
 * Injected into the page with chrome.scripting, so it must be self-contained.
 */
export function fillFields(fills: FieldFill[]): string[] {
    const notify = (element: Element) => {
        element.dispatchEvent(new Event("input", { bubbles: true }));
        element.dispatchEvent(new Event("change", { bubbles: true }));
    };

    const fill = (element: HTMLElement, value: string): boolean => {
        if (element instanceof HTMLInputElement && (element.type === "radio" || element.type === "checkbox")) {
            if (!element.checked) element.click();
            return element.checked;
        }
        if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
            // Frameworks such as React only notice a value set through the native setter.
            const prototype = Object.getPrototypeOf(element);
            Object.getOwnPropertyDescriptor(prototype, "value")!.set!.call(element, value);
            notify(element);
            return element.value !== "";
        }
        if (element instanceof HTMLSelectElement) {
            const wanted = value.trim().toLowerCase();
            const option = [...element.options].find(
                (o) => (o.textContent ?? "").replace(/\s+/g, " ").trim().toLowerCase() === wanted
            );
            if (!option) return false;
            element.value = option.value;
            notify(element);
            return true;
        }
        const role = element.getAttribute("role");
        if (role === "radio" || role === "checkbox") {
            if (element.getAttribute("aria-checked") !== "true") element.click();
            return true;
        }
        element.focus();
        element.textContent = value;
        notify(element);
        return true;
    };

    return fills
        .filter(({ fieldId, value }) => {
            const element = document.querySelector<HTMLElement>(`[data-ai-field="${CSS.escape(fieldId)}"]`);
            return !element || !fill(element, value);
        })
        .map(({ fieldId }) => fieldId);
}
