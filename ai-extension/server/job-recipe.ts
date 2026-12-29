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

                const publishDate = (recipe.publishDate && part(recipe.publishDate).attr("datetime")) || text(recipe.publishDate);
                const salaryRange = text(recipe.salaryRange);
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

const KEPT_ATTRIBUTES = new Set(["class", "id", "href", "datetime", "data-testid"]);

/** The structure of the page, small enough for the model. */
export function compactJobHtml(html: string, maxChars: number): string {
    const $ = cheerio.load(html);
    $("head, script, style, noscript, svg, iframe, template, nav, footer, img").remove();
    $("*")
        .contents()
        .filter((_, node) => node.type === "comment")
        .remove();
    $("*").each((_, element) => {
        if (!("attribs" in element)) return;
        for (const name of Object.keys(element.attribs)) {
            if (!KEPT_ATTRIBUTES.has(name)) $(element).removeAttr(name);
        }
    });
    return oneLine($("body").html() ?? "").slice(0, maxChars);
}
