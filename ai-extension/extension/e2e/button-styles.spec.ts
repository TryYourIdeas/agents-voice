// Loads the built extension (run `npm run build` first) and checks that every side-panel button
// is drawn as a button. Needs no ai-extension server. Set SCREENSHOT_PATH to keep a picture.
import { test, expect, chromium } from "@playwright/test";
import path from "node:path";

const EXTENSION_PATH = path.resolve(import.meta.dirname, "../dist");

test("side panel: buttons look like buttons", async () => {
    const context = await chromium.launchPersistentContext("", {
        channel: "chromium",
        args: [`--disable-extensions-except=${EXTENSION_PATH}`, `--load-extension=${EXTENSION_PATH}`],
    });

    try {
        let [background] = context.serviceWorkers();
        if (!background) background = await context.waitForEvent("serviceworker");
        const extensionId = background.url().split("/")[2];

        const panel = await context.newPage();
        await panel.setViewportSize({ width: 360, height: 520 });
        await panel.route("http://localhost:4100/**", (route) =>
            route.fulfill({ json: { reply: "Here is what I think about **this page**." } })
        );
        await panel.goto(`chrome-extension://${extensionId}/src/sidepanel/index.html`);
        await panel.getByRole("textbox", { name: /message/i }).fill("Review this page");
        await panel.getByRole("button", { name: /send/i }).click();
        await expect(panel.locator("li")).toHaveCount(2);
        await panel.mouse.move(0, 0); // otherwise Send stays in its hover colour

        for (const name of ["Use selection", "Use page", "Save as Markdown", "Send"]) {
            const button = panel.getByRole("button", { name });
            await expect(button).toHaveCSS("border-top-width", "1px");
            await expect(button).toHaveCSS("border-top-left-radius", "6px");
            await expect(button).toHaveCSS("cursor", "pointer");
            await expect(button).toHaveCSS("height", "32px");
        }
        await expect(panel.getByRole("button", { name: "Send" })).toHaveCSS("background-color", "rgb(37, 99, 235)");

        if (process.env.SCREENSHOT_PATH) await panel.screenshot({ path: process.env.SCREENSHOT_PATH });
    } finally {
        await context.close();
    }
});
