import { describe, it, expect } from "vitest";
import { fieldIdentity } from "./fieldIdentity.ts";

const page = (body: string) => (document.body.innerHTML = body);

describe("fieldIdentity", () => {
    it("changes when the same node is reused for another question", () => {
        page(`<label for="a">Why us?</label><textarea id="a" data-ai-field="f1"></textarea>`);
        const before = fieldIdentity(["f1"]);
        document.querySelector("label")!.textContent = "Salary expectation?";
        expect(fieldIdentity(["f1"])).not.toBe(before);
    });

    it("looks at the surrounding text of a field without a label", () => {
        page(`<div><p>Why us?</p><div contenteditable="true" data-ai-field="f1">old</div></div>`);
        const before = fieldIdentity(["f1"]);
        document.querySelector("[data-ai-field]")!.textContent = "typed by the user";
        expect(fieldIdentity(["f1"])).toBe(before);
        document.querySelector("p")!.textContent = "Notice period?";
        expect(fieldIdentity(["f1"])).not.toBe(before);
    });
});
