import { describe, expect, it } from "vitest";
import { compactJobHtml, parseJobPostings, recipeProblem, recipeSchema } from "./job-recipe.ts";

const recipe = { item: "li", title: "h3", link: "a", idParams: [], publishDate: "time", salaryRange: ".pay", jobType: ".place" };

describe("parseJobPostings", () => {
    it("reads the values and skips entries with no title or usable link", () => {
        const html = `<ul>
          <li><h3> Senior
             Dev </h3><a href="/j/1">see</a><time datetime="2026-12-28">yesterday</time><span class="pay">R$ 10k–12k</span><span class="place">Remoto</span></li>
          <li><h3></h3><a href="/j/2">x</a></li>
          <li><h3>Bad</h3><a href="javascript:void(0)">x</a></li>
          <li><h3>Mail</h3><a href="mailto:a@b.example">x</a></li>
          <li><h3>No link</h3></li></ul>`;
        expect(parseJobPostings(html, recipe, "https://a.example/list")).toEqual([
            {
                identity: "https://a.example/j/1",
                title: "Senior Dev",
                url: "https://a.example/j/1",
                publishDate: "2026-12-28",
                salaryRange: "R$ 10k–12k",
                jobType: "remote",
            },
        ]);
    });

    it("leaves out the values a job does not have, and keeps the text of a date", () => {
        const html = `<ul><li><h3>Dev</h3><a href="/j/1">see</a></li><li><h3>Ops</h3><a href="/j/2">see</a><time>2 days ago</time></li></ul>`;
        const [dev, ops] = parseJobPostings(html, recipe, "https://a.example/");
        expect(Object.keys(dev).sort()).toEqual(["identity", "title", "url"]);
        expect(ops.publishDate).toBe("2 days ago");
    });

    it("uses the item when it is the link", () => {
        const got = parseJobPostings(`<a class="job" href="/j/3"><b>Ops</b></a>`, { item: "a.job", title: "b", link: "a", idParams: [] }, "https://a.example/");
        expect(got.map((p) => p.url)).toEqual(["https://a.example/j/3"]);
    });

    it("finds nothing with a selector that is not valid", () => {
        expect(parseJobPostings("<ul><li></li></ul>", { ...recipe, item: "li[" }, "https://a.example/")).toEqual([]);
    });
});

describe("recipeSchema", () => {
    it("takes null for a value the page does not show", () => {
        const parsed = recipeSchema.parse({ item: "li", title: "h3", link: "a", salaryRange: null, jobType: "" });
        expect(parsed).toEqual({ item: "li", title: "h3", link: "a", idParams: [] });
    });
});

describe("recipeProblem", () => {
    it("names what is wrong with a recipe", () => {
        const posting = { identity: "https://a.example/j", title: "t", url: "https://a.example/j" };
        expect(recipeProblem([])).toMatch(/no job/i);
        expect(recipeProblem([posting])).toBeUndefined();
        // A promoted entry shows one job two times.
        expect(recipeProblem([posting, posting])).toBeUndefined();
        expect(recipeProblem([posting, { ...posting, title: "other" }])).toMatch(/same identity/i);
    });
});

describe("compactJobHtml", () => {
    it("keeps the structure the model needs and drops the rest", () => {
        const html = `<html><head><title>t</title></head><body><nav>menu</nav><!-- note --><script>x()</script><style>a{}</style>
          <div class="c" id="i" data-testid="d" style="x" onclick="y()"><a href="/j">Dev</a><time datetime="2026-01-01">d</time></div><footer>f</footer></body></html>`;
        const compact = compactJobHtml(html, 10_000);
        for (const kept of ['class="c"', 'id="i"', 'data-testid="d"', 'href="/j"', 'datetime="2026-01-01"']) expect(compact).toContain(kept);
        for (const gone of ["menu", "note", "x()", "a{}", "onclick", "style=", "<footer"]) expect(compact).not.toContain(gone);
        expect(compactJobHtml(html, 20)).toHaveLength(20);
    });
});

describe("links of a page", () => {
    const plain = { item: "li", title: "h3", link: "a", idParams: [] };
    const li = (href: string) => `<ul><li><h3>Dev</h3><a href="${href}">see</a></li></ul>`;

    it("skips a link to a place on the same page", () => {
        expect(parseJobPostings(li("#"), plain, "https://a.example/list")).toEqual([]);
        expect(parseJobPostings(li("#/job/7"), plain, "https://a.example/list")).toHaveLength(1);
    });
});

describe("compactJobHtml with a long list", () => {
    const card = (n: number) => `<a class="card" href="/j/${n}"><h3>Job ${n}</h3></a>`;

    it("shows the model only the first entries of a list, so that the page fits its context", () => {
        const html = `<div>${Array.from({ length: 24 }, (_, i) => card(i + 1)).join("")}</div><div class="after">end</div>`;
        const compact = compactJobHtml(html, 10_000);
        expect(compact).toContain("Job 3");
        expect(compact).not.toContain("Job 4");
        expect(compact).toContain("end");
    });

    it("keeps a few like parts, and parts with no link", () => {
        const four = [1, 2, 3, 4].map(card).join("");
        const sections = Array.from({ length: 6 }, (_, i) => `<section><p>part ${i + 1}</p></section>`).join("");
        const compact = compactJobHtml(`<div>${four}</div>${sections}`, 10_000);
        expect(compact).toContain("Job 4");
        expect(compact).toContain("part 6");
    });
});

describe("salary range", () => {
    it("is left out when it has no number: the selector found something else", () => {
        const html = `<ul><li><h3>Dev</h3><a href="/j/1">see</a><span class="pay">Dev</span></li></ul>`;
        const [job] = parseJobPostings(html, { item: "li", title: "h3", link: "a", idParams: [], salaryRange: ".pay" }, "https://a.example/");
        expect(job).not.toHaveProperty("salaryRange");
    });
});

describe("salary and date that the recipe misses", () => {
    const card = `<ul><li><h3>Dev</h3><a href="/j/1">see</a><span class="chip">251-500</span><div>$30,000 - $45,000</div><div>3 hours ago</div></li></ul>`;
    const plain = { item: "li", title: "h3", link: "a", idParams: [] };
    const read = (recipe: object, html = card) => parseJobPostings(html, { ...plain, ...recipe }, "https://a.example/")[0];

    it("takes them from the text of the job when there is no selector or it finds something else", () => {
        for (const recipe of [{}, { salaryRange: "h3", publishDate: ".none" }]) {
            expect(read(recipe)).toMatchObject({ salaryRange: "$30,000 - $45,000", publishDate: "3 hours ago" });
        }
    });

    it("keeps what a good selector finds", () => {
        const html = `<ul><li><h3>Dev</h3><a href="/j/1">see</a><b>$500 bonus</b><i class="pay">R$ 12.000</i><em class="d">Yesterday</em></li></ul>`;
        expect(read({ salaryRange: ".pay", publishDate: ".d" }, html)).toMatchObject({ salaryRange: "R$ 12.000", publishDate: "Yesterday" });
    });

    it("takes digits with no currency only when the job shows no amount", () => {
        const job = `<ul><li><h3>Dev</h3><a href="/j/1">see</a><i class="pay">12000 - 15000</i></li></ul>`;
        expect(read({ salaryRange: ".pay" }, job).salaryRange).toBe("12000 - 15000");
        expect(read({ salaryRange: ".pay" }, job.replace("</li>", "<b>$90,000</b></li>")).salaryRange).toBe("$90,000");
    });

    it("finds none in a job that shows none", () => {
        const job = read({}, `<ul><li><h3>Dev</h3><a href="/j/1">see</a><span>251-500</span></li></ul>`);
        expect(job).not.toHaveProperty("salaryRange");
        expect(job).not.toHaveProperty("publishDate");
    });
});
