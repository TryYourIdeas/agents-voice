import { describe, it, expect, afterEach } from "vitest";
import { cancelPick, pickField } from "./fieldPick.ts";

const send = (selector: string, type = "click") => {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true });
    document.querySelector(selector)!.dispatchEvent(event);
    return event;
};
const picked = () => [...document.querySelectorAll("[data-ai-pick]")].map((element) => element.id);
const html = (body: string) => (document.body.innerHTML = body);

afterEach(() => cancelPick());

describe("pickField", () => {
    it("tags the clicked field and stops the page from reacting", async () => {
        html(`<input type="checkbox" id="c"><input id="n" data-ai-pick>`);
        let reactions = 0;
        document.querySelector("#c")!.addEventListener("mousedown", () => reactions++);
        const done = pickField();
        send("#c", "mousedown");
        const event = send("#c");
        await expect(done).resolves.toBe(true);
        expect(event.defaultPrevented).toBe(true);
        expect(reactions).toBe(0);
        expect((document.querySelector("#c") as HTMLInputElement).checked).toBe(false);
        expect(picked()).toEqual(["c"]);
    });

    it("picks the control of a clicked label", async () => {
        html(`<label id="l"><input type="radio" id="r" hidden>Yes</label>`);
        const done = pickField();
        send("#l");
        await expect(done).resolves.toBe(true);
        expect(picked()).toEqual(["r"]);
    });

    it("lets other clicks through and keeps waiting", async () => {
        html(`<p id="p">Help</p><input type="password" id="s"><input id="n">`);
        const done = pickField();
        expect(send("#p").defaultPrevented).toBe(false);
        expect(send("#s").defaultPrevented).toBe(false);
        send("#n");
        await expect(done).resolves.toBe(true);
        expect(picked()).toEqual(["n"]);
    });

    it("resolves false on Escape and on cancelPick, and then leaves the page alone", async () => {
        html(`<input id="n" style="outline: 1px dotted red">`);
        const escaped = pickField();
        send("#n", "mouseover");
        const field = document.querySelector<HTMLElement>("#n")!;
        expect(field.style.outline).toContain("solid");
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        await expect(escaped).resolves.toBe(false);
        expect(field.style.outline).toContain("dotted");

        const cancelled = pickField();
        cancelPick();
        await expect(cancelled).resolves.toBe(false);
        expect(send("#n").defaultPrevented).toBe(false);
        expect(picked()).toEqual([]);
    });
});
