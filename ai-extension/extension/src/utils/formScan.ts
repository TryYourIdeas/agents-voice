export interface FormField {
    id: string;
    kind: "text" | "select" | "radio" | "checkbox";
    label: string;
    /** The input type, so the agent can format dates and numbers. */
    format?: string;
    options?: string[];
    /** What a picked field already holds. */
    value?: string;
    /** The character limit of a picked field. */
    maxLength?: number;
}

export interface FormSnapshot {
    fields: FormField[];
    html: string;
    truncated: boolean;
    /** The field the user picked (marked data-ai-pick) and the fields that answer the same question. */
    selected?: { id: string; group: string[] };
}

/**
 * Tags the fillable fields of the page with data-ai-field and returns them with
 * a trimmed copy of the page for the agent to read. It is injected into the page
 * with chrome.scripting, so it must not use anything declared outside itself.
 */
export function scanForm(maxChars: number): FormSnapshot {
    const clean = (text: string | null | undefined) => (text ?? "").replace(/\s+/g, " ").trim().slice(0, 300);

    // A label's text without the text of the controls nested in it.
    const textOf = (element: Element | null | undefined) => {
        if (!element) return "";
        const copy = element.cloneNode(true) as Element;
        copy.querySelectorAll("select, textarea, script, style").forEach((child) => child.remove());
        return clean(copy.textContent);
    };

    const labelOf = (element: Element) => {
        const labelledBy = (element.getAttribute("aria-labelledby") ?? "")
            .split(/\s+/)
            .map((id) => (id ? textOf(document.getElementById(id)) : ""))
            .join(" ");
        return (
            clean(labelledBy) ||
            clean(element.getAttribute("aria-label")) ||
            textOf((element as HTMLInputElement).labels?.[0] ?? element.closest("label")) ||
            clean(element.getAttribute("placeholder")) ||
            (element.matches("[role=radio], [role=checkbox]")
                ? textOf(element) || clean(element.getAttribute("data-value"))
                : "") ||
            clean(element.getAttribute("value")) ||
            clean(element.getAttribute("name"))
        );
    };

    const isVisible = (element: Element) => {
        if (element.closest("[hidden], [aria-hidden=true]")) return false;
        // Styled radios and checkboxes often hide the input and show its label.
        const shown = (element as HTMLInputElement).labels?.[0] ?? element;
        const check = (shown as { checkVisibility?: (options: object) => boolean }).checkVisibility;
        return check ? check.call(shown, { visibilityProperty: true }) : true;
    };

    const picked = document.querySelector("[data-ai-pick]");

    const groupOf = (element: Element): Element[] => {
        if (element instanceof HTMLInputElement && (element.type === "radio" || element.type === "checkbox")) {
            if (!element.name) return [element];
            return [...document.querySelectorAll<HTMLInputElement>(`input[type=${element.type}]`)].filter(
                (other) => other.name === element.name && other.form === element.form
            );
        }
        const role = element.getAttribute("role");
        const holder =
            role === "radio"
                ? element.closest("[role=radiogroup]")
                : role === "checkbox"
                  ? element.closest("[role=group], fieldset")
                  : null;
        return holder ? [...holder.querySelectorAll(`[role=${role}]`)] : [element];
    };
    const group = new Set(picked ? groupOf(picked) : []);

    // `wanted`: the user picked this question, so what it already holds does not rule it out.
    const describe = (element: Element, wanted: boolean): Omit<FormField, "id" | "label"> | undefined => {
        // A custom list looks like a text box, but typing into it selects nothing.
        const autocomplete = element.getAttribute("aria-autocomplete");
        if (
            element.getAttribute("role") === "combobox" ||
            element.getAttribute("aria-haspopup") === "listbox" ||
            (autocomplete && autocomplete !== "none")
        ) {
            return;
        }
        if (element instanceof HTMLInputElement) {
            if (element.disabled || element.readOnly) return;
            if (element.type === "radio") {
                const group = element.name
                    ? [...document.querySelectorAll<HTMLInputElement>("input[type=radio]")].filter(
                          (other) => other.name === element.name && other.form === element.form
                      )
                    : [element];
                return !wanted && group.some((other) => other.checked) ? undefined : { kind: "radio" };
            }
            if (element.type === "checkbox") return !wanted && element.checked ? undefined : { kind: "checkbox" };
            const types = ["text", "email", "tel", "url", "number", "date", "datetime-local", "month", "week", "time"];
            if (!types.includes(element.type) || (!wanted && element.value.trim())) return;
            return { kind: "text", format: element.type };
        }
        if (element instanceof HTMLTextAreaElement) {
            return element.disabled || element.readOnly || (!wanted && element.value.trim()) ? undefined : { kind: "text" };
        }
        if (element instanceof HTMLSelectElement) {
            const chosen = element.options[element.selectedIndex];
            // The first option is shown by default; it only counts as chosen when the page says so.
            const filled = chosen && chosen.value !== "" && (element.selectedIndex > 0 || chosen.defaultSelected);
            if (element.disabled || element.multiple || (!wanted && filled)) return;
            return { kind: "select", options: [...element.options].map((o) => clean(o.textContent)).filter(Boolean) };
        }
        const role = element.getAttribute("role");
        if (element.getAttribute("aria-disabled") === "true") return;
        if (role === "radio") {
            const group = element.closest("[role=radiogroup]") ?? element;
            const checked = group.matches("[aria-checked=true]") || group.querySelector("[aria-checked=true]");
            return !wanted && checked ? undefined : { kind: "radio" };
        }
        if (role === "checkbox") {
            return !wanted && element.getAttribute("aria-checked") === "true" ? undefined : { kind: "checkbox" };
        }
        return !wanted && clean(element.textContent) ? undefined : { kind: "text" };
    };

    /** The current text and limit of the picked element. */
    const holds = (element: Element, kind: FormField["kind"]) => {
        const extra: Pick<FormField, "value" | "maxLength"> = {};
        if (kind === "radio" || kind === "checkbox") return extra;
        let value = element.textContent ?? "";
        if (element instanceof HTMLSelectElement) {
            const chosen = element.options[element.selectedIndex];
            value = chosen && chosen.value !== "" ? (chosen.textContent ?? "") : "";
        } else if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
            value = element.value;
        }
        if (value.trim()) extra.value = value.trim();
        const limit = Number(element.getAttribute("maxlength"));
        if (limit > 0) extra.maxLength = limit;
        return extra;
    };

    document.querySelectorAll("[data-ai-field]").forEach((element) => element.removeAttribute("data-ai-field"));
    const fields: FormField[] = [];
    let selected: string | undefined;
    const members: string[] = [];
    const selector =
        "input, textarea, select, [role=radio], [role=checkbox], [role=textbox], [contenteditable=''], [contenteditable=true]";
    for (const element of document.querySelectorAll(selector)) {
        const description = isVisible(element) ? describe(element, group.has(element)) : undefined;
        if (!description) continue;
        const id = `f${fields.length + 1}`;
        element.setAttribute("data-ai-field", id);
        const extra = element === picked ? holds(element, description.kind) : {};
        fields.push({ id, label: labelOf(element), ...description, ...extra });
        if (element === picked) selected = id;
        if (group.has(element)) members.push(id);
    }

    // Used once, so a later "Fill form" treats this field as filled.
    picked?.removeAttribute("data-ai-pick");

    const body = document.body.cloneNode(true) as HTMLElement;
    body.querySelectorAll(
        "script, style, noscript, template, svg, canvas, img, video, audio, iframe, link, meta, [hidden]"
    ).forEach((element) => element.remove());
    // What the user already typed stays in the page.
    body.querySelectorAll("textarea, [contenteditable], [role=textbox]").forEach((element) => {
        element.textContent = "";
    });
    const keep = [
        "data-ai-field", "id", "name", "type", "for", "role", "placeholder", "title", "required",
        "aria-label", "aria-labelledby", "aria-describedby",
    ];
    for (const element of body.querySelectorAll("*")) {
        const choice = element.matches("input[type=radio], input[type=checkbox], option");
        for (const { name } of [...element.attributes]) {
            if (!keep.includes(name) && !(choice && name === "value")) element.removeAttribute(name);
        }
    }
    const comments = document.createTreeWalker(body, NodeFilter.SHOW_COMMENT);
    const found: Node[] = [];
    while (comments.nextNode()) found.push(comments.currentNode);
    found.forEach((comment) => comment.parentNode?.removeChild(comment));
    // Innermost first, so wrappers that become empty go too.
    for (const element of [...body.querySelectorAll("div, span, p, li, ul, ol, section")].reverse()) {
        if (!element.children.length && !element.attributes.length && !element.textContent?.trim()) element.remove();
    }
    const html = body.innerHTML.replace(/\s+/g, " ").replace(/> </g, "><").trim();

    const snapshot: FormSnapshot = { fields, html: html.slice(0, maxChars), truncated: html.length > maxChars };
    if (selected) snapshot.selected = { id: selected, group: members };
    return snapshot;
}
