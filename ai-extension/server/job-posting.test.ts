import { describe, expect, it } from "vitest";
import { classifyJobType, jobIdentity } from "./job-posting.ts";

describe("jobIdentity", () => {
    it("ignores parameters that do not identify the job", () => {
        expect(jobIdentity("https://a.example/view?trk=9&jk=1#top", ["jk"])).toBe("https://a.example/view?jk=1");
        expect(jobIdentity("https://a.example/view?b=2&a=1", ["b", "a"])).toBe("https://a.example/view?a=1&b=2");
    });

    it("keeps the other parameters when none of the named ones is there, without the tracking ones", () => {
        expect(jobIdentity("https://a.example/view?id=1&utm_source=x&trk=2", [])).toBe("https://a.example/view?id=1");
        expect(jobIdentity("https://a.example/view?id=2", ["jk"])).toBe("https://a.example/view?id=2");
    });

    it("keeps the hash of a page that routes with it", () => {
        expect(jobIdentity("https://a.example/#/job/7", [])).toBe("https://a.example/#/job/7");
    });
});

describe("classifyJobType", () => {
    it.each([
        ["Remote", "remote"],
        ["Trabalho remoto", "remote"],
        ["Home office", "remote"],
        ["On-site", "on-site"],
        ["Presencial", "on-site"],
        ["Híbrido", "mixed"],
        ["Hybrid remote", "mixed"],
        ["Remote or on-site", "mixed"],
        ["Not remote", undefined],
        ["Full time", undefined],
    ])("reads %s", (text, type) => expect(classifyJobType(text)).toBe(type));
});
