import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { pollOnce, RETRY_DELAY_MS } from "./scheduler.ts";
import { setDeviceStatus } from "./lib/device-status.ts";

vi.mock("./lib/tasks.ts", () => ({
    listActiveTaskNames: () => ["job"],
    tryReadTask: () => ({
        name: "job",
        scheduleType: "once",
        schedule: "2026-01-01T00:00:00Z",
        destinationChat: "@x",
        status: "active",
    }),
    updateLastRun: vi.fn(),
    archiveTask: vi.fn(),
    readTaskMemory: vi.fn(),
}));

// A client whose chat lookup fails, so every run that gets this far fails.
function brokenClient() {
    return { pupPage: { evaluate: vi.fn().mockRejectedValue(new Error("Connection error.")) } };
}

beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

describe("pollOnce on a device that is not connected", () => {
    it.each(["pending", "disconnected"] as const)("leaves the client alone while %s", async (state) => {
        const client = brokenClient(); // destroy() leaves pupPage set
        setDeviceStatus(`d-${state}`, { state });
        await pollOnce(`d-${state}`, client);
        expect(client.pupPage.evaluate).not.toHaveBeenCalled();
    });

    it("leaves the client alone before the device reports any status", async () => {
        const client = brokenClient();
        await pollOnce("d-booting", client);
        expect(client.pupPage.evaluate).not.toHaveBeenCalled();
    });
});

describe("pollOnce after a failed run", () => {
    it("waits RETRY_DELAY_MS before retrying, and never gives the task up", async () => {
        const client = brokenClient();
        setDeviceStatus("d-failing", { state: "connected" });

        await pollOnce("d-failing", client);
        vi.advanceTimersByTime(RETRY_DELAY_MS - 1);
        await pollOnce("d-failing", client);
        expect(client.pupPage.evaluate).toHaveBeenCalledTimes(1);

        for (let runs = 2; runs <= 4; runs++) {
            vi.advanceTimersByTime(RETRY_DELAY_MS);
            await pollOnce("d-failing", client);
            expect(client.pupPage.evaluate).toHaveBeenCalledTimes(runs);
        }
    });
});
