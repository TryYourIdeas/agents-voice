// Loads the built extension (run `npm run build` first), clicks "Save as Markdown" in the side
// panel and checks the downloaded zip. Needs no ai-extension server.
import { test, expect, chromium } from "@playwright/test";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { unzipSync, strFromU8 } from "fflate";

const EXTENSION_PATH = path.resolve(import.meta.dirname, "../dist");
const PNG = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64"
);
const PARAGRAPH = `<p>${"A sentence that is long enough, with commas, to count as article text. ".repeat(8)}</p>`;

test("side panel: save the current page as a Markdown zip", async () => {
    const server = createServer((request, response) => {
        if (request.url === "/pixel.png") {
            response.writeHead(200, { "content-type": "image/png" }).end(PNG);
            return;
        }
        response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(
            `<html><head><title>E2E Article</title></head><body><nav>Menu</nav><article>
             ${PARAGRAPH}<img srcset="/pixel.png 1x" alt="pixel">${PARAGRAPH}</article></body></html>`
        );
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

        const article = await context.newPage();
        await article.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
        const panel = await context.newPage();
        await panel.goto(`chrome-extension://${extensionId}/src/sidepanel/index.html`);
        // The panel is a tab here, so put the article back in front: it is "the active tab".
        await article.bringToFront();

        const downloading = panel.waitForEvent("download");
        await panel.getByRole("button", { name: /save as markdown/i }).dispatchEvent("click");
        const download = await downloading;

        expect(download.suggestedFilename()).toBe("e2e-article.zip");
        const files = unzipSync(new Uint8Array(await readFile(await download.path())));
        expect(Object.keys(files).sort()).toEqual(["e2e-article.md", "images/01-pixel.png"]);
        const markdown = strFromU8(files["e2e-article.md"]);
        expect(markdown).toContain("![pixel](images/01-pixel.png)");
        expect(markdown).not.toContain("Menu");
    } finally {
        await context.close();
        server.close();
    }
});
