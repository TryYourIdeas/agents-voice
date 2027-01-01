// Loads the built extension (run `npm run build` first) and helps with one field of a form.
// The agent server is faked, so no server or model is needed; picking, scanning and filling are real.
import { test, expect, chromium, type Page } from "@playwright/test";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";

const EXTENSION_PATH = path.resolve(import.meta.dirname, "../dist");
const FORM = `<html><head><title>E2E Job</title></head><body><h1>Storage engineer</h1><form>
  <p>Cover letter</p><div id="letter" contenteditable="true"><p>Dear team,</p></div>
  <label for="why">Why do you want to work here?</label><textarea id="why" maxlength="300">I like storage.</textarea>
  <fieldset><legend>Remote?</legend><label><input type="radio" name="remote" id="yes">Yes</label>
  <label><input type="radio" name="remote" id="no">No</label></fieldset>
</form></body></html>`;

/** The picker is injected after the button press; it is ready once it outlines the field. */
async function waitForPicker(page: Page, selector: string) {
    await expect
        .poll(async () => {
            await page.mouse.move(0, 0);
            await page.hover(selector);
            return page.$eval(selector, (element) => (element as HTMLElement).style.outline);
        })
        .toContain("solid");
}

test("side panel: pick a field, change the draft, fill it", async () => {
    const server = createServer((_request, response) => {
        response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(FORM);
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const context = await chromium.launchPersistentContext("", {
        channel: "chromium",
        args: [`--disable-extensions-except=${EXTENSION_PATH}`, `--load-extension=${EXTENSION_PATH}`],
    });

    try {
        let [background] = context.serviceWorkers();
        if (!background) background = await context.waitForEvent("serviceworker");
        const extensionId = background.url().split("/")[2];

        const page = await context.newPage();
        await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
        const panel = await context.newPage();

        const asked: Record<string, any>[] = [];
        const scanned: { label: string }[][] = [];
        await panel.route("http://localhost:*/**", async (route) => {
            // The panel reads the job watches when it opens.
            if (route.request().url().endsWith("/api/jobs/watches")) return route.fulfill({ json: { watches: [] } });
            const body = route.request().postDataJSON();
            if (route.request().url().endsWith("/api/chat/log")) return route.fulfill({ status: 204 });
            if (route.request().url().endsWith("/api/forms/analyze")) {
                scanned.push(body.fields);
                return route.fulfill({ json: { truncated: false, questions: [] } });
            }
            asked.push(body);
            if (body.title && body.fields[0].value === "Dear team,") {
                return route.fulfill({
                    json: {
                        question: "Cover letter", kind: "text", fieldIds: [body.selectedId], options: [],
                        draft: ["Dear team,\nStorage is my work."], missing: [], sources: [], tooLong: false,
                    },
                });
            }
            const radios = body.fields[0].kind === "radio";
            return route.fulfill({
                json: {
                    question: radios ? "Remote?" : "Why do you want to work here?",
                    kind: body.fields[0].kind,
                    fieldIds: body.fields.map((field: { id: string }) => field.id),
                    options: radios ? ["Yes", "No"] : [],
                    draft: [radios ? "No" : body.instructions.length ? "Storage is my work." : "A longer first draft."],
                    missing: [],
                    sources: ["work.md"],
                    tooLong: false,
                },
            });
        });
        await panel.goto(`chrome-extension://${extensionId}/src/sidepanel/index.html`);
        // The panel is a tab here, so put the form back in front: it is "the active tab".
        await page.bringToFront();
        const press = (name: string) => panel.getByRole("button", { name, exact: true }).dispatchEvent("click");

        await press("Help with a field");
        await waitForPicker(page, "#why");
        await page.click("#why");
        await expect(panel.getByText("Current text: I like storage.")).toBeVisible();
        await expect(panel.getByText("A longer first draft.")).toBeVisible();
        await expect(page.locator("#why")).toHaveValue("I like storage.");
        expect(asked[0].fields).toMatchObject([{ value: "I like storage.", maxLength: 300 }]);
        await panel.getByRole("textbox", { name: "Message" }).fill("shorter");
        await press("Send");
        await expect(panel.getByText("Storage is my work.")).toBeVisible();
        await expect(panel.getByRole("button", { name: "Send", exact: true })).toBeEnabled();
        await panel.screenshot({ path: "test-results/field-draft.png" });
        await press("Fill in");
        await expect(page.locator("#why")).toHaveValue("Storage is my work.");

        await press("Help with a field");
        await waitForPicker(page, "#yes");
        await page.click("#yes");
        await expect(panel.getByText("Field: Remote?")).toBeVisible();
        await expect(page.locator("#yes")).not.toBeChecked();
        expect(asked.at(-1)!.fields).toHaveLength(2);
        await press("Fill in");
        await expect(page.locator("#no")).toBeChecked();

        await press("Help with a field");
        await waitForPicker(page, "#letter");
        await page.click("#letter");
        await expect(panel.getByText("Field: Cover letter")).toBeVisible();
        await press("Fill in");
        await expect.poll(() => page.locator("#letter").innerText()).toMatch(/Dear team,\s+Storage is my work\./);
        await expect(panel.getByText("Filled. Review the form before you submit it.")).toHaveCount(3);

        // The fields drafted above are filled now: Fill form must not offer them again.
        await press("Fill form");
        await expect(panel.getByText("I found no empty form fields on this page.")).toBeVisible();
        expect(scanned).toEqual([]);

        await press("Help with a field");
        await waitForPicker(page, "#why");
        await page.keyboard.press("Escape");
        await expect(panel.getByText("No field was picked.")).toBeVisible();
        await expect(panel.getByRole("button", { name: "Help with a field" })).toBeEnabled();
    } finally {
        await context.close();
        server.close();
    }
});
