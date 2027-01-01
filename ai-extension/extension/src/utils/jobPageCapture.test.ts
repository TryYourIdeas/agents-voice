import { describe, expect, it } from "vitest";
import { captureJobPage, countReadyJobs } from "./jobPageCapture.ts";

describe("captureJobPage", () => {
    it("removes what the server does not read and leaves the page as it is", () => {
        document.body.innerHTML = `<ul><li>Dev</li></ul><!-- note --><script>x()</script><style>a{}</style><img src="a.png"><svg></svg><iframe></iframe>`;
        const { html, baseUrl } = captureJobPage(1_500_000);
        expect(baseUrl).toBe(document.baseURI);
        expect(html).toContain("<li>Dev</li>");
        expect(html).not.toMatch(/<(script|style|img|svg|iframe)|note/);
        expect(document.querySelector("img")).not.toBeNull();
        expect(captureJobPage(10).html).toHaveLength(10);
    });
});

describe("countReadyJobs", () => {
    it("counts only the items that have a title and a link, not the placeholders", () => {
        document.body.innerHTML = `<ul><li class="job"><h3></h3><a></a></li><li class="job"><h3>Dev</h3><a href="/1">x</a></li></ul>`;
        expect(countReadyJobs("li.job", "h3", "a")).toBe(1);
        document.body.innerHTML = `<a class="job" href="/2"><h3>Ops</h3></a>`;
        expect(countReadyJobs("a.job", "h3", "a")).toBe(1);
        expect(countReadyJobs("li[", "h3", "a")).toBe(0);
    });
});
