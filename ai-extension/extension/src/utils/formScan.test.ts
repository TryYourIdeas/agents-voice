import { describe, it, expect } from "vitest";
import { scanForm } from "./formScan.ts";

const scan = (html: string) => {
    document.body.innerHTML = html;
    return scanForm(100000);
};

describe("scanForm", () => {
    it("lists fillable fields with their kind, label and options, and tags them", () => {
        const { fields, html } = scan(`
            <label for="n">Full name</label><input id="n">
            <label>Born <input type="date"></label>
            <label><input type="radio" name="v" value="y"> Yes</label>
            <label>Country <select><option value="">Choose</option><option value="br">Brazil</option></select></label>
            <textarea aria-label="About you"></textarea>
            <div role="checkbox" aria-checked="false" aria-label="Remote"></div>`);

        expect(fields).toEqual([
            { id: "f1", kind: "text", label: "Full name", format: "text" },
            { id: "f2", kind: "text", label: "Born", format: "date" },
            { id: "f3", kind: "radio", label: "Yes" },
            { id: "f4", kind: "select", label: "Country", options: ["Choose", "Brazil"] },
            { id: "f5", kind: "text", label: "About you" },
            { id: "f6", kind: "checkbox", label: "Remote" },
        ]);
        expect(document.querySelector("#n")?.getAttribute("data-ai-field")).toBe("f1");
        expect(html).toContain('data-ai-field="f1"');
    });

    it("leaves out filled, secret, hidden and unusable fields", () => {
        const { fields, html } = scan(`
            <input value="typed-secret">
            <input type="password" value="hunter2">
            <input type="hidden" value="token123">
            <input type="file"><input type="submit"><input type="search">
            <input disabled><input readonly>
            <div hidden><input></div>
            <textarea>my draft</textarea>
            <label><input type="radio" name="g" checked> A</label><label><input type="radio" name="g"> B</label>
            <input type="checkbox" checked>
            <select><option>x</option><option value="b" selected>chosen</option></select>
            <div role="radiogroup"><div role="radio" aria-checked="true">1</div><div role="radio">2</div></div>
            <input aria-label="only">`);

        expect(fields.map((f) => f.label)).toEqual(["only"]);
        for (const secret of ["typed-secret", "hunter2", "token123", "my draft"]) {
            expect(html).not.toContain(secret);
        }
    });

    it("trims the page down to what identifies a form", () => {
        const { html } = scan(`
            <script>var a = 1;</script><style>p{}</style><!-- note --><svg><path/></svg>
            <div class="x" style="color:red" onclick="go()"><div></div><p>Question?</p><input></div>`);

        expect(html).toBe('<div><p>Question?</p><input data-ai-field="f1"></div>');
    });

    it("keeps radio values and cuts very long pages", () => {
        document.body.innerHTML = '<input type="radio" value="yes"><p>' + "a".repeat(100) + "</p>";
        const result = scanForm(60);
        expect(result.html).toHaveLength(60);
        expect(result.html).toContain('value="yes"');
        expect(result.truncated).toBe(true);
    });
});

describe("scanForm with a picked field", () => {
    it("includes a picked field that has text, with its text and limit", () => {
        const { fields, selected } = scan(`<input id="a"><textarea data-ai-pick maxlength="200">my start</textarea>`);
        expect(fields[1]).toEqual({ id: "f2", kind: "text", label: "", value: "my start", maxLength: 200 });
        expect(selected).toEqual({ id: "f2", group: ["f2"] });
    });

    it("includes the whole group of a picked radio, although one is checked", () => {
        const { selected } = scan(`
            <label><input type="radio" name="v" checked> Yes</label>
            <label><input type="radio" name="v" data-ai-pick> No</label>`);
        expect(selected).toEqual({ id: "f2", group: ["f1", "f2"] });
    });

    it("groups ARIA checkboxes by their fieldset", () => {
        const { selected } = scan(`
            <fieldset><div role="checkbox" aria-checked="true">A</div><div role="checkbox" data-ai-pick>B</div></fieldset>
            <div role="checkbox">C</div>`);
        expect(selected).toEqual({ id: "f2", group: ["f1", "f2"] });
    });

    it("gives the chosen option of a picked select as its value", () => {
        const { fields } = scan(`<select data-ai-pick><option value=""></option><option value="br" selected>Brazil</option></select>`);
        expect(fields[0]).toMatchObject({ kind: "select", value: "Brazil" });
    });

    it("reports no selection for a picked password field", () => {
        expect(scan(`<input type="password" data-ai-pick value="x">`).selected).toBeUndefined();
    });
});

describe("scanForm after review", () => {
    it("uses the pick mark once, so a later scan treats the field as filled", () => {
        scan(`<textarea data-ai-pick>done</textarea><input>`);
        expect(scanForm(1000).fields).toHaveLength(1);
    });

    it("leaves out custom lists that look like text boxes", () => {
        const { fields, selected } = scan(`
            <input role="combobox"><input aria-autocomplete="list"><input aria-haspopup="listbox" data-ai-pick>
            <input aria-autocomplete="none">`);
        expect(fields).toHaveLength(1);
        expect(selected).toBeUndefined();
    });
});
