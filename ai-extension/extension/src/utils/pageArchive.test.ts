import { describe, it, expect, vi } from "vitest";
import { unzipSync, strFromU8 } from "fflate";
import { buildPageArchive } from "./pageArchive.ts";

const filler = "This sentence is long enough, with commas, to count as article text for the reader. ".repeat(8);

function page(body: string, extra: Partial<{ url: string; title: string; head: string }> = {}) {
    const title = extra.title ?? "My Article";
    return {
        url: extra.url ?? "https://example.com/blog/post",
        title,
        html: `<html><head><title>${title}</title>${extra.head ?? ""}</head><body>${body}</body></html>`,
    };
}

const article = (inner: string) =>
    page(`<nav><a href="/menu">Site menu</a></nav><article><p>${filler}</p>${inner}<p>${filler}</p></article><footer>Footer junk</footer>`);

const imageFetch = () =>
    vi.fn(async (_url: string, _init?: RequestInit) => new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/png" } }));

async function build(input: ReturnType<typeof page>, fetchImage = imageFetch()) {
    const result = await buildPageArchive(input, fetchImage as unknown as typeof fetch);
    const files = unzipSync(result.data);
    const name = Object.keys(files).find((f) => f.endsWith(".md"))!;
    return { ...result, files, markdown: strFromU8(files[name]), fetchImage };
}

describe("buildPageArchive", () => {
    it("keeps the main content and drops navigation and footer", async () => {
        const { markdown, filename, files } = await build(
            article("<h2>Section</h2><ul><li>one</li></ul><pre><code>let a = 1;</code></pre><table><tr><th>k</th></tr><tr><td>v</td></tr></table>")
        );
        expect(filename).toBe("my-article.zip");
        expect(Object.keys(files)).toEqual(["my-article.md"]);
        expect(markdown).toContain("# My Article");
        expect(markdown).toContain("Source: <https://example.com/blog/post>");
        expect(markdown).toContain("## Section");
        expect(markdown).toMatch(/-\s+one/);
        expect(markdown).toContain("```\nlet a = 1;\n```");
        expect(markdown).toContain("| k |");
        expect(markdown).not.toContain("Site menu");
        expect(markdown).not.toContain("Footer junk");
    });

    it("downloads images into the zip and links them relatively", async () => {
        const { markdown, files, fetchImage } = await build(article('<img src="../img/My%20Chart.png" alt="chart">'));
        expect(fetchImage.mock.calls[0]).toEqual(["https://example.com/img/My%20Chart.png", expect.anything()]);
        expect(markdown).toContain("![chart](images/01-my-chart.png)");
        expect(files["images/01-my-chart.png"]).toEqual(new Uint8Array([1, 2, 3]));
    });

    it("handles lazy-loaded and data: images", async () => {
        const { markdown } = await build(
            article('<img data-src="/lazy.png" alt="lazy"><img src="data:image/png;base64,AQID" alt="inline">')
        );
        expect(markdown).toContain("![lazy](images/01-lazy.png)");
        expect(markdown).toContain("![inline](images/02-image.png)");
    });

    it("resolves links and images against <base>", async () => {
        const { markdown, fetchImage } = await build(
            page(`<article><p>${filler}</p><p><a href="more">more</a></p><img src="a.png"><p>${filler}</p></article>`, {
                head: '<base href="https://cdn.example.org/root/">',
            })
        );
        expect(markdown).toContain("[more](https://cdn.example.org/root/more)");
        expect(fetchImage.mock.calls[0][0]).toBe("https://cdn.example.org/root/a.png");
    });

    it("downloads a repeated image once", async () => {
        const { files, fetchImage } = await build(article('<img src="/a.png"><p>between</p><img src="/a.png">'));
        expect(fetchImage).toHaveBeenCalledTimes(1);
        expect(Object.keys(files).filter((f) => f.startsWith("images/"))).toHaveLength(1);
    });

    it("keeps the remote URL and counts images that are not images or fail", async () => {
        const fetchImage = vi.fn(async (url: string) => {
            if (url.endsWith("down.png")) throw new Error("network");
            return new Response("<html>login</html>", { headers: { "content-type": "text/html" } });
        });
        const { markdown, failedImages, files } = await build(
            article('<img src="/down.png" alt="a"><img src="/login.png" alt="b">'),
            fetchImage as never
        );
        expect(failedImages).toBe(2);
        expect(markdown).toContain("![a](https://example.com/down.png)");
        expect(markdown).toContain("![b](https://example.com/login.png)");
        expect(Object.keys(files)).toHaveLength(1);
    });

    it("converts the whole body when there is no article", async () => {
        const { markdown } = await build(page(""));
        expect(markdown).toContain("# My Article");
        const short = await build(page("<div>Just a tiny note</div>"));
        expect(short.markdown).toContain("Just a tiny note");
    });

    it.each([
        ["a/b: c?", "a-b-c.zip"],
        ["Año nuevo — 東京", "año-nuevo-東京.zip"],
        ["???", "page.zip"],
    ])("builds a safe filename from %s", async (title, expected) => {
        const { filename } = await build(page("<p>x</p>", { title }));
        expect(filename).toBe(expected);
    });
});
