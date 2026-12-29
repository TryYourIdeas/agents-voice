// Applies a parsing recipe to the HTML of a page. No code from a model or a page runs.
import * as cheerio from "cheerio";
import { z } from "zod";
import { classifyJobType, jobIdentity, type JobPosting, type ParsingRecipe } from "./job-posting.ts";

const optionalSelector = z
    .string()
    .nullish()
    .transform((selector) => selector || undefined);

export const recipeSchema = z.object({
    item: z.string().min(1),
    title: z.string().min(1),
    link: z.string().min(1),
    idParams: z.array(z.string()).default([]),
    publishDate: optionalSelector,
    salaryRange: optionalSelector,
    jobType: optionalSelector,
});

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

function webUrl(href: string | undefined, pageUrl: string): string | undefined {
    // "#" alone is a button, not the address of a job. A hash route ("#/job/7") is one.
    if (!href || /^#(?![/!])/.test(href)) return undefined;
    try {
        const url = new URL(href, pageUrl);
        return /^https?:$/.test(url.protocol) ? url.href : undefined;
    } catch {
        return undefined;
    }
}

const MONEY = /(?:[$€£]|R\$|\b(?:USD|EUR|BRL))\s?\d|\d\s?(?:€|(?:USD|EUR|BRL)\b)/i;
const DATE = /\d+\s(?:minute|hour|day|week|month)s?\sago|\b(?:há|hace)\s\d+|^\d{4}-\d{2}-\d{2}$/i;
const MAX_VALUE_CHARS = 80;

/** The jobs of a page. A job that is on the page two times is given two times. */
export function parseJobPostings(html: string, recipe: ParsingRecipe, pageUrl: string): JobPosting[] {
    const $ = cheerio.load(html);
    try {
        return $(recipe.item)
            .toArray()
            .flatMap((element) => {
                const item = $(element);
                const part = (selector: string) => (item.is(selector) ? item : item.find(selector).first());
                const text = (selector: string | undefined) => (selector ? oneLine(part(selector).text()) : "");
                const title = text(recipe.title);
                const url = webUrl(part(recipe.link).attr("href"), pageUrl);
                if (!title || !url) return [];

                // A small model often mixes up like elements, so money and dates are also found by their text.
                const inJob = (value: RegExp) =>
                    item
                        .find("*")
                        .toArray()
                        .filter((child) => !$(child).children().length)
                        .map((child) => oneLine($(child).text()))
                        .find((found) => found.length <= MAX_VALUE_CHARS && value.test(found));
                const dated = recipe.publishDate ? part(recipe.publishDate) : undefined;
                const publishDate = dated?.attr("datetime") || text(recipe.publishDate) || inJob(DATE);
                const picked = text(recipe.salaryRange);
                // Digits alone ("251-500") can be anything, so an amount of money in the job wins over them.
                const salaryRange = MONEY.test(picked) ? picked : (inJob(MONEY) ?? (/\d/.test(picked) ? picked : ""));
                const jobType = classifyJobType(text(recipe.jobType));
                return [
                    {
                        identity: jobIdentity(url, recipe.idParams),
                        title,
                        url,
                        ...(publishDate && { publishDate }),
                        ...(salaryRange && { salaryRange }),
                        ...(jobType && { jobType }),
                    },
                ];
            });
    } catch {
        // A selector that cheerio cannot read.
        return [];
    }
}

/** Why a new recipe cannot be kept. */
export function recipeProblem(postings: JobPosting[]): string | undefined {
    if (!postings.length) return "The recipe found no job with a title and a link.";
    // One job can be on the page two times (a promoted entry). Two titles with one identity cannot.
    const titles = new Map(postings.map((posting) => [posting.identity, posting.title]));
    if (postings.some((posting) => titles.get(posting.identity) !== posting.title)) {
        return "Two jobs have the same identity. Name the query parameters that identify a job in idParams.";
    }
    return undefined;
}

/** A group this big of like entries with links is a list; the model needs only the first ones to see the pattern. */
const LIST_SIZE = 5;
const LIST_SAMPLE = 3;

function shortenLists($: cheerio.CheerioAPI): void {
    $("body, body *").each((_, parent) => {
        const groups = new Map<string, ReturnType<typeof $>[number][]>();
        for (const child of $(parent).children().toArray()) {
            if (!$(child).is("a[href]") && !$(child).find("a[href]").length) continue;
            const kind = `${child.tagName}.${child.attribs.class ?? ""}`;
            const group = groups.get(kind);
            if (group) group.push(child);
            else groups.set(kind, [child]);
        }
        for (const group of groups.values()) {
            if (group.length >= LIST_SIZE) $(group.slice(LIST_SAMPLE)).remove();
        }
    });
}

const KEPT_ATTRIBUTES = new Set(["class", "id", "href", "datetime", "data-testid"]);

/** The structure of the page, small enough for the model. */
export function compactJobHtml(html: string, maxChars: number): string {
    const $ = cheerio.load(html);
    $("head, script, style, noscript, svg, iframe, template, nav, footer, img").remove();
    $("*")
        .contents()
        .filter((_, node) => node.type === "comment")
        .remove();
    shortenLists($);
    $("*").each((_, element) => {
        if (!("attribs" in element)) return;
        for (const name of Object.keys(element.attribs)) {
            if (!KEPT_ATTRIBUTES.has(name)) $(element).removeAttr(name);
        }
    });
    return oneLine($("body").html() ?? "").slice(0, maxChars);
}
