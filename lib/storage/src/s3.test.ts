import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { s3ConfigFromEnv, storageFromEnv } from "./config.ts";
import { NotFound } from "./errors.ts";
import { FakeS3 } from "./fake-s3.ts";
import { createLocalDriver } from "./local-driver.ts";
import { createS3Driver } from "./s3-driver.ts";
import { createStorage } from "./storage.ts";
import { contract } from "./storage.contract.ts";
import type { Storage } from "./types.ts";

const make = async (client: any = new FakeS3(), prefix = "p") => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "storage-"));
    return createStorage({ local: createLocalDriver(dir), s3: createS3Driver({ bucket: "b", prefix, client }) });
};

contract("s3 (fake)", () => make(), "/s3");
contract("s3 (fake, no prefix)", () => make(new FakeS3(), ""), "/s3");

contract("s3 (fake, restricted IAM policy)", () => make(new FakeS3(1000, true)), "/s3");

describe("s3 driver", () => {
    it("lists all entries across result pages", async () => {
        const storage = await make();
        for (let i = 0; i < 1500; i++) await storage.save(`/s3/d/${i}.txt`, "x");
        expect(await storage.ls("/s3/d")).toHaveLength(1500);
    });

    it("puts keys below the prefix and the scope", async () => {
        const client = new FakeS3();
        await (await make(client)).scope("devices/a").save("/s3/x.md", "1");
        expect([...client.objects.keys()]).toEqual(["p/devices/a/x.md"]);
    });

    it("does not list a directory marker object", async () => {
        const client = new FakeS3();
        client.objects.set("p/d/", { body: new Uint8Array(), etag: '"0"' });
        const storage = await make(client);
        expect(await storage.ls("/s3/d")).toEqual([]);
        expect(await storage.stat("/s3/d")).toMatchObject({ type: "directory" });
    });

    it("passes other errors through", async () => {
        const denied = { send: async () => { throw Object.assign(new Error("denied"), { name: "AccessDenied" }); } };
        const storage = await make(denied);
        for (const call of [() => storage.load("/s3/x"), () => storage.stat("/s3/x"), () => storage.save("/s3/x", "1")]) {
            await expect(call()).rejects.toThrow("denied");
            await expect(call()).rejects.not.toThrow(NotFound);
        }
    });
});

describe.skipIf(!process.env.STORAGE_TEST_BUCKET)("s3 (real)", () => {
    const used: Storage[] = [];
    // Below the configured prefix: an IAM policy limited to that prefix refuses any other key.
    const real = async () => {
        const prefix = [s3ConfigFromEnv(process.env)?.prefix, "storage-test", randomUUID()].filter(Boolean).join("/");
        const storage = storageFromEnv(
            { ...process.env, STORAGE_S3_BUCKET: process.env.STORAGE_TEST_BUCKET, STORAGE_S3_PREFIX: prefix },
            await fs.mkdtemp(path.join(os.tmpdir(), "storage-")),
        );
        used.push(storage);
        return storage;
    };
    const removeBelow = async (storage: Storage, dir: string): Promise<void> => {
        for (const { name, type } of await storage.ls(dir)) {
            await (type === "directory" ? removeBelow(storage, `${dir}/${name}`) : storage.remove(`${dir}/${name}`));
        }
    };
    afterAll(async () => {
        for (const storage of used) await removeBelow(storage, "/s3");
    }, 60_000);
    contract("contract", real, "/s3");
});

describe("s3ConfigFromEnv", () => {
    it("is undefined without a bucket", () => {
        expect(s3ConfigFromEnv({ STORAGE_S3_REGION: "sa-east-1" })).toBeUndefined();
    });

    it("needs both key variables for explicit credentials", () => {
        expect(s3ConfigFromEnv({ STORAGE_S3_BUCKET: "b", STORAGE_S3_ACCESS_KEY_ID: "id" })?.credentials).toBeUndefined();
        expect(s3ConfigFromEnv({ STORAGE_S3_BUCKET: "b", STORAGE_S3_ACCESS_KEY_ID: "id", STORAGE_S3_SECRET_ACCESS_KEY: "k" })?.credentials)
            .toEqual({ accessKeyId: "id", secretAccessKey: "k" });
    });

    it("trims prefix slashes and drops empty values", () => {
        expect(s3ConfigFromEnv({ STORAGE_S3_BUCKET: "b", STORAGE_S3_PREFIX: "/a/b/", STORAGE_S3_REGION: "", STORAGE_S3_ENDPOINT: "" }))
            .toEqual({ bucket: "b", prefix: "a/b", region: undefined, endpoint: undefined, credentials: undefined });
    });
});
