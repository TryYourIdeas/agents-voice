import { describe, it, expect } from "vitest";
import { deviceStorage } from "./device-storage.ts";

const config = { configurable: { thread_id: "device:zz-storage-test:chat" } };

describe("deviceStorage", () => {
    it.each(["notes/a.md", "/notes/a.md", "/local/notes/a.md", "devices/zz-storage-test/notes/a.md"])("maps %s to the local notes/a.md", (input) => {
        expect(deviceStorage(config, input)).toMatchObject({ path: "notes/a.md", onS3: false });
    });

    it("maps /s3/a.md to S3", () => {
        expect(deviceStorage(config, "/s3/a.md")).toMatchObject({ path: "/s3/a.md", onS3: true });
    });

    it.each(["../other/x", "/s3/../other/x", "/local/../other/x", "devices/zz-storage-test/../../../etc/passwd"])("rejects %s", (input) => {
        expect(() => deviceStorage(config, input)).toThrow(/escapes the device's own directory/);
    });

    it("needs a device context", () => {
        expect(() => deviceStorage({}, "a")).toThrow(/no device context/);
    });
});
