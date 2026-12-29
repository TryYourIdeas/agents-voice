import { describe, expect, it } from "vitest";
import { captureJobPage } from "./jobPageCapture.ts";

describe("captureJobPage", () => {
    it("removes what the server does not read and leaves the page as it is", () => {
        document.body.innerHTML = `<ul><li>Dev</li></ul><!-- note --><script>x()</script><style>a{}</style><img src="a.png"><svg></svg><iframe></iframe>`;
        const html = captureJobPage(1_500_000);
        expect(html).toContain("<li>Dev</li>");
        expect(html).not.toMatch(/<(script|style|img|svg|iframe)|note/);
        expect(document.querySelector("img")).not.toBeNull();
        expect(captureJobPage(10)).toHaveLength(10);
    });
});
