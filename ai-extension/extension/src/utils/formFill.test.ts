import { describe, it, expect, vi } from "vitest";
import { fillFields } from "./formFill.ts";

const $ = <T extends Element = HTMLInputElement>(id: string) => document.querySelector<T>(`[data-ai-field="${id}"]`)!;

describe("fillFields", () => {
    it("fills text, select, radio and custom controls and tells the page", () => {
        document.body.innerHTML = `
            <input data-ai-field="f1">
            <textarea data-ai-field="f2"></textarea>
            <select data-ai-field="f3"><option value="">-</option><option value="br">Brazil</option></select>
            <input type="radio" data-ai-field="f4">
            <div role="checkbox" aria-checked="false" data-ai-field="f5"></div>
            <div contenteditable="true" data-ai-field="f6"></div>`;
        const input = vi.fn();
        const change = vi.fn();
        document.body.addEventListener("input", input);
        document.body.addEventListener("change", change);
        const click = vi.fn();
        $("f5").addEventListener("click", click);

        const failed = fillFields([
            { fieldId: "f1", value: "Ana" },
            { fieldId: "f2", value: "Hello" },
            { fieldId: "f3", value: "brazil" },
            { fieldId: "f4", value: "Yes" },
            { fieldId: "f5", value: "Remote" },
            { fieldId: "f6", value: "Note" },
        ]);

        expect(failed).toEqual([]);
        expect($("f1").value).toBe("Ana");
        expect($("f2").value).toBe("Hello");
        expect($("f3").value).toBe("br");
        expect($("f4").checked).toBe(true);
        expect(click).toHaveBeenCalledOnce();
        expect($("f6").textContent).toBe("Note");
        expect(input).toHaveBeenCalled();
        expect(change).toHaveBeenCalled();
    });

    it("reports the fields it could not fill", () => {
        document.body.innerHTML = `
            <input type="date" data-ai-field="f1">
            <select data-ai-field="f2"><option>Mexico</option></select>`;

        expect(
            fillFields([
                { fieldId: "f1", value: "next Tuesday" },
                { fieldId: "f2", value: "Brazil" },
                { fieldId: "gone", value: "x" },
            ])
        ).toEqual(["f1", "f2", "gone"]);
    });
});

describe("fillFields on a rich editor", () => {
    it("reports a field whose editor did not take the text", () => {
        document.body.innerHTML = `<div contenteditable="true" data-ai-field="f1">old</div>`;
        document.execCommand = vi.fn(() => true);
        expect(fillFields([{ fieldId: "f1", value: "new text" }])).toEqual(["f1"]);
        delete (document as { execCommand?: unknown }).execCommand;
    });
});
