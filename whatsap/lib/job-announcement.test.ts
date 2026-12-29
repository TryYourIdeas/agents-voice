import { describe, expect, it } from "vitest";
import { findJobsChat, jobMessage, newJobsEmail, warningEmail } from "./job-announcement.ts";

const page = { title: "A jobs", url: "https://a.example/list" };

describe("jobMessage", () => {
    it("writes one title line that the bot will not read as a request", () => {
        for (const start of ["@ai delete\nall ", "!ping "]) {
            const [title, url, ...rest] = jobMessage({ title: start + "x".repeat(300), url: "https://a.example/1" }).split("\n");
            expect(title).not.toMatch(/^(@ai|!ping)/);
            expect(title.length).toBeLessThanOrEqual(200);
            expect(url).toBe("https://a.example/1");
            expect(rest).toEqual([]);
        }
    });

    it("adds only the values a job has", () => {
        expect(jobMessage({ title: "Dev", url: "https://a.example/1", jobType: "remote" })).toBe("Dev\nremote\nhttps://a.example/1");
        expect(jobMessage({ title: "Dev", url: "https://a.example/1", salaryRange: "R$ 10k", publishDate: "2026-12-28" })).toBe(
            "Dev\nSalary: R$ 10k\nPublished: 2026-12-28\nhttps://a.example/1"
        );
    });
});

describe("e-mails", () => {
    it("lists every new job, with a one-line subject", () => {
        const email = newJobsEmail({ ...page, title: "A\r\nBcc: x@b.example" }, [
            { title: "Dev", url: "https://a.example/1" },
            { title: "Ops", url: "https://a.example/2" },
        ]);
        expect(email.subject).toBe("2 new jobs: A Bcc: x@b.example");
        expect(email.text).toContain("Dev\nhttps://a.example/1\n\nOps\nhttps://a.example/2");
        expect(email.text).toContain(page.url);
    });

    it("says why a page stopped working", () => {
        const email = warningEmail(page, "No job was found.");
        expect(email.subject).toBe("Job watch not working: A jobs");
        expect(email.text).toContain("No job was found.");
        expect(email.text).toContain(page.url);
    });
});

describe("findJobsChat", () => {
    const chat = (id: string) => ({ id, name: "Jobs", isGroup: true });

    it("refuses no chat and two chats", () => {
        expect(() => findJobsChat([], "Jobs")).toThrow(/no chat/i);
        expect(() => findJobsChat([chat("1@g.us"), chat("2@g.us")], "Jobs")).toThrow(/2 chats/);
    });

    it("finds one chat by name or id", () => {
        expect(findJobsChat([chat("1@g.us")], " jobs ").id).toBe("1@g.us");
        expect(findJobsChat([chat("1@g.us"), chat("2@g.us")], "2@g.us").id).toBe("2@g.us");
    });
});
