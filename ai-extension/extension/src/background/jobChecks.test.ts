import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { registerJobChecks, runDueChecks } from "./jobChecks.ts";

const SERVER = "http://server";
const DUE = { id: 1, url: "https://a.example/list", itemSelector: "li", due: true };
const TAB = 42;

let matches: boolean;
const tabs = { create: vi.fn(), get: vi.fn(), remove: vi.fn() };
const executeScript = vi.fn();
const alarms = { get: vi.fn(), create: vi.fn(), onAlarm: { addListener: vi.fn() } };
const onStartup = { addListener: vi.fn() };
const fetchMock = vi.fn();
const sent = () => fetchMock.mock.calls.filter(([, init]) => init?.method === "POST").map(([url, init]) => [url, JSON.parse(init.body)]);

async function run() {
    const done = runDueChecks(SERVER);
    await vi.runAllTimersAsync();
    await done;
}

beforeEach(() => {
    vi.useFakeTimers();
    matches = true;
    tabs.create.mockReset().mockResolvedValue({ id: TAB });
    tabs.get.mockReset().mockResolvedValue({ status: "complete" });
    tabs.remove.mockReset().mockResolvedValue(undefined);
    // The selector test has arguments that are a string; the capture has a number.
    executeScript.mockReset().mockImplementation(async ({ args }) => [{ result: typeof args[0] === "string" ? matches : "<ul></ul>" }]);
    alarms.get.mockReset().mockResolvedValue(undefined);
    alarms.create.mockReset();
    fetchMock.mockReset().mockImplementation(async (_url, init) => ({
        ok: true,
        json: async () => (init ? { found: 1, added: 0 } : { watches: [DUE, { ...DUE, id: 2, due: false }] }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("chrome", { tabs, scripting: { executeScript }, alarms, runtime: { onStartup } });
});
afterEach(() => vi.useRealTimers());

describe("runDueChecks", () => {
    it("opens only due watches in an inactive tab, sends the page and closes the tab", async () => {
        await run();
        expect(tabs.create.mock.calls).toEqual([[{ url: DUE.url, active: false }]]);
        expect(sent()).toEqual([[`${SERVER}/api/jobs/watches/1/check`, { html: "<ul></ul>" }]]);
        expect(tabs.remove).toHaveBeenCalledWith(TAB);
    });

    it("sends the page even when no item appears", async () => {
        matches = false;
        await run();
        expect(sent()[0][1]).toEqual({ html: "<ul></ul>" });
    });

    it("reports a page it cannot read and still closes the tab", async () => {
        executeScript.mockRejectedValue(new Error("Cannot access contents of the page"));
        await run();
        expect(sent()[0][1]).toEqual({ error: "Cannot access contents of the page" });
        expect(tabs.remove).toHaveBeenCalledWith(TAB);
    });

    it("reports a tab that does not load", async () => {
        tabs.get.mockResolvedValue({ status: "loading" });
        await run();
        expect(sent()[0][1]).toEqual({ error: "The tab did not load." });
        expect(tabs.remove).toHaveBeenCalledWith(TAB);
    });

    it("does not start a second run while one runs", async () => {
        const first = runDueChecks(SERVER);
        const second = runDueChecks(SERVER);
        await vi.runAllTimersAsync();
        await Promise.all([first, second]);
        expect(tabs.create).toHaveBeenCalledTimes(1);
    });

    it("opens nothing when the server is down", async () => {
        fetchMock.mockRejectedValue(new Error("refused"));
        await run();
        expect(tabs.create).not.toHaveBeenCalled();
    });
});

describe("registerJobChecks", () => {
    it("makes the alarm one time and runs on it and at browser start", async () => {
        registerJobChecks(SERVER);
        await vi.runAllTimersAsync();
        expect(alarms.create).toHaveBeenCalledWith("job-checks", { periodInMinutes: 30 });
        expect(onStartup.addListener).toHaveBeenCalled();

        alarms.create.mockClear();
        alarms.get.mockResolvedValue({ name: "job-checks" });
        registerJobChecks(SERVER);
        await vi.runAllTimersAsync();
        expect(alarms.create).not.toHaveBeenCalled();
    });
});
