// Loads the built extension (run `npm run build` first) and watches a job page with the real agent server.
// The model and the WhatsApp bot are faked, so nothing is sent. Port 3200 (AI_EXTENSION_PORT) must be free.
import { test, expect, chromium, type BrowserContext } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

const EXTENSION_PATH = path.resolve(import.meta.dirname, "../dist");
const SERVER_PATH = path.resolve(import.meta.dirname, "../../server");
const PORT = process.env.AI_EXTENSION_PORT || "3200";
const RECIPE = { item: "li.job", title: "h3", link: "a", jobType: ".place", idParams: [] };

const jobs = [{ id: 1, title: "Backend Developer" }];
// The list is drawn by a script, as most job sites do.
const jobPage = () => `<html><head><title>E2E Jobs</title></head><body><ul id="list"></ul><script>
  setTimeout(() => { document.getElementById("list").innerHTML = ${JSON.stringify(
      jobs.map((j) => `<li class="job"><h3>${j.title}</h3><a href="/jobs/${j.id}">Details</a><span class="place">Remote</span></li>`).join("")
  )}; }, 300);
</script></body></html>`;

async function listen(server: Server): Promise<string> {
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

/** Answers like the Messages API, streamed, with the recipe as the text. */
const model = createServer((_request, response) => {
    const events = [
        { type: "message_start", message: { id: "m", type: "message", role: "assistant", model: "fake", content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 1 } } },
        { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
        { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: JSON.stringify(RECIPE) } },
        { type: "content_block_stop", index: 0 },
        { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 1 } },
        { type: "message_stop" },
    ];
    response.writeHead(200, { "content-type": "text/event-stream" });
    response.end(events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(""));
});

test("Get Recent Jobs: watch a page and announce the new job", async () => {
    const taken = await fetch(`http://localhost:${PORT}/health`).then(() => true, () => false);
    expect(taken, `port ${PORT} is in use: build and run with another AI_EXTENSION_PORT`).toBe(false);

    const sent: { path: string; token: unknown; body: any }[] = [];
    const bot = createServer(async (request, response) => {
        let raw = "";
        for await (const chunk of request) raw += chunk;
        sent.push({ path: request.url!, token: request.headers["x-jobs-token"], body: JSON.parse(raw) });
        response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ sent: true, result: "posted" }));
    });
    const site = createServer((_request, response) => {
        response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(jobPage());
    });
    const [siteUrl, modelUrl, botUrl] = [await listen(site), await listen(model), await listen(bot)];
    const data = mkdtempSync(path.join(tmpdir(), "jobs-e2e-"));
    const server = spawn("node", ["index.ts"], {
        cwd: SERVER_PATH,
        stdio: ["ignore", "inherit", "inherit"],
        env: {
            ...process.env,
            PORT,
            EXTENSION_ID: "kbemgcmgfjcmpfhfcpfgfpanaommfgco",
            ANTHROPIC_BASE_URL: modelUrl,
            ANTHROPIC_API_KEY: "fake",
            ANTHROPIC_MODEL: "fake",
            WHATSAP_API_URL: botUrl,
            JOBS_ANNOUNCE_TOKEN: "e2e-token",
            JOBS_DB: path.join(data, "jobs.db"),
            JOBS_CHECK_INTERVAL_MS: "1000",
        },
    });
    let context: BrowserContext | undefined;

    // All that can fail is inside: the server and the stubs must not outlive the test.
    try {
        context = await chromium.launchPersistentContext("", {
            channel: "chromium",
            args: [`--disable-extensions-except=${EXTENSION_PATH}`, `--load-extension=${EXTENSION_PATH}`],
        });
        await expect.poll(() => fetch(`http://localhost:${PORT}/health`).then((r) => r.ok, () => false)).toBe(true);
        let [background] = context.serviceWorkers();
        if (!background) background = await context.waitForEvent("serviceworker");
        const extensionId = background.url().split("/")[2];

        const page = await context.newPage();
        await page.goto(`${siteUrl}/`);
        const panel = await context.newPage();
        await panel.goto(`chrome-extension://${extensionId}/src/sidepanel/index.html`);
        // The panel is a tab here, so put the job page back in front: it is "the active tab".
        await page.bringToFront();
        await expect(page.getByText("Backend Developer")).toBeVisible();

        await panel.getByRole("button", { name: "Get Recent Jobs" }).dispatchEvent("click");
        await expect(panel.getByText("1 job now")).toBeVisible();
        await expect(panel.getByRole("button", { name: "Stop watching E2E Jobs" })).toBeVisible();
        expect(sent).toEqual([]);
        await panel.screenshot({ path: "test-results/recent-jobs.png" });

        jobs.push({ id: 2, title: "Platform Engineer" });
        const openTabs = context.pages().length;
        await panel.waitForTimeout(1100);
        await background.evaluate(() => chrome.alarms.create("job-checks", { when: Date.now() + 100 }));

        await expect.poll(() => sent.map((s) => s.path), { timeout: 20_000 }).toEqual(["/api/jobs/email", "/api/jobs/post"]);
        expect(sent.every((s) => s.token === "e2e-token")).toBe(true);
        expect(sent[0].body).toMatchObject({ kind: "new-jobs", jobs: [{ title: "Platform Engineer" }] });
        expect(sent[1].body.job).toMatchObject({ title: "Platform Engineer", url: `${siteUrl}/jobs/2`, jobType: "remote" });
        await expect.poll(() => context!.pages().length).toBe(openTabs);
    } finally {
        await context?.close();
        server.kill();
        for (const stub of [site, model, bot]) stub.close();
        rmSync(data, { recursive: true, force: true });
    }
});
