// Loads the built extension (run `npm run build` first) and fills a form from the side panel.
// The agent server is faked, so no server or model is needed; scanning and filling are real.
import { test, expect, chromium } from "@playwright/test";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";

const EXTENSION_PATH = path.resolve(import.meta.dirname, "../dist");
const FORM = `<html><head><title>E2E Form</title></head><body><form>
  <label for="name">Full name</label><input id="name">
  <fieldset><legend>Visa?</legend><label><input type="radio" name="visa">Yes</label>
  <label><input type="radio" name="visa">No</label></fieldset>
  <label>Country <select id="country"><option value=""></option><option value="br">Brazil</option></select></label>
  <label for="city">City</label><input id="city">
</form></body></html>`;

test("side panel: fill a form, confirming and asking", async () => {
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

        const saved: string[] = [];
        const logged: string[] = [];
        await panel.route("http://localhost:*/**", async (route) => {
            // The panel reads the job watches when it opens.
            if (route.request().url().endsWith("/api/jobs/watches")) return route.fulfill({ json: { watches: [] } });
            const body = route.request().postDataJSON();
            if (route.request().url().endsWith("/api/chat/log")) {
                logged.push(body.userMessage);
                return route.fulfill({ status: 204 });
            }
            if (route.request().url().endsWith("/api/knowledge")) {
                saved.push(body.text);
                return route.fulfill({ json: { path: "city.md", description: "City" } });
            }
            const ids = body.fields.map((field: { id: string }) => field.id);
            const q = (question: string, kind: string, fieldIds: string[], options: string[], answer: string[] | null) =>
                ({ question, kind, fieldIds, options, answer, source: null });
            return route.fulfill({
                json: {
                    truncated: false,
                    questions: [
                        q("Full name", "text", [ids[0]], [], ["Ana Souza"]),
                        q("Visa?", "radio", [ids[1], ids[2]], ["Yes", "No"], ["No"]),
                        q("Country", "select", [ids[3]], ["Brazil"], ["Brazil"]),
                        q("City", "text", [ids[4]], [], null),
                    ],
                },
            });
        });
        await panel.goto(`chrome-extension://${extensionId}/src/sidepanel/index.html`);
        // The panel is a tab here, so put the form back in front: it is "the active tab".
        await page.bringToFront();

        const press = (name: string) => panel.getByRole("button", { name, exact: true }).dispatchEvent("click");
        await press("Fill form");
        await expect(panel.getByText("Question 1 of 4")).toBeVisible();
        await expect(page.locator("#name")).toHaveValue("");
        await press("Fill in");
        await expect(page.locator("#name")).toHaveValue("Ana Souza");
        await expect(panel.getByText("Question 2 of 4")).toBeVisible();
        await press("Fill in");
        await expect(panel.getByText("Question 3 of 4")).toBeVisible();
        await press("Fill in");
        await expect(panel.getByText("Question 4 of 4")).toBeVisible();
        await panel.getByRole("textbox", { name: "Message" }).fill("Florianópolis");
        await press("Send");

        await expect(panel.getByText("Done: filled 4 of 4")).toBeVisible();
        await expect(page.getByRole("radio", { name: "No" })).toBeChecked();
        await expect(page.locator("#country")).toHaveValue("br");
        await expect(page.locator("#city")).toHaveValue("Florianópolis");
        await expect.poll(() => saved).toEqual(["## City\n\nFlorianópolis"]);
        await expect.poll(() => logged).toEqual(["Fill in", "Fill in", "Fill in", "Florianópolis"]);
        await panel.screenshot({ path: "test-results/fill-form.png" });
    } finally {
        await context.close();
        server.close();
    }
});
