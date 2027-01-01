import { describe, it, expect, afterAll } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createExecuteBashTool } from "./execute-bash.tool.ts";

const device = "zz-bash-test";
const deviceDir = path.resolve("devices", device);

afterAll(() => fs.rmSync(deviceDir, { recursive: true, force: true }));

describe("execute_bash", () => {
    it("runs from the device directory so relative paths match the file tools", async () => {
        const tool = createExecuteBashTool();
        const out = await tool.invoke({ command: "pwd && mkdir -p notes && echo hi > notes/a.md" }, { configurable: { thread_id: `device:${device}:chat` } });
        expect(String(out).trim().split("\n")[0]).toBe(deviceDir);
        expect(fs.readFileSync(path.join(deviceDir, "notes", "a.md"), "utf-8")).toBe("hi\n");
    });

    it("does not give storage or AWS credentials to the shell", async () => {
        process.env.STORAGE_S3_SECRET_ACCESS_KEY = "storage-secret-value";
        process.env.AWS_SECRET_ACCESS_KEY = "aws-secret-value";
        try {
            const out = String(await createExecuteBashTool().invoke({ command: "env" }, { configurable: { thread_id: `device:${device}:chat` } }));
            expect(out).not.toContain("storage-secret-value");
            expect(out).not.toContain("aws-secret-value");
            expect(out).toContain("PATH=");
        } finally {
            delete process.env.STORAGE_S3_SECRET_ACCESS_KEY;
            delete process.env.AWS_SECRET_ACCESS_KEY;
        }
    });

    it("does not give the outbox token to the shell", async () => {
        process.env.OUTBOX_UI_TOKEN = "outbox-secret-value";
        try {
            const out = String(await createExecuteBashTool().invoke({ command: "env" }, { configurable: { thread_id: `device:${device}:chat` } }));
            expect(out).not.toContain("outbox-secret-value");
        } finally {
            delete process.env.OUTBOX_UI_TOKEN;
        }
    });

    it("does not give the job announcement token to the shell", async () => {
        process.env.JOBS_ANNOUNCE_TOKEN = "jobs-secret-value";
        try {
            const out = String(await createExecuteBashTool().invoke({ command: "env" }, { configurable: { thread_id: `device:${device}:chat` } }));
            expect(out).not.toContain("jobs-secret-value");
        } finally {
            delete process.env.JOBS_ANNOUNCE_TOKEN;
        }
    });
});
