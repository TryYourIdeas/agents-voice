// The Job Watch terms and the pure rules of one job posting.

export type JobType = "remote" | "on-site" | "mixed";

/** The CSS selectors that find the jobs on one page. It is data, not code. */
export interface ParsingRecipe {
    item: string;
    title: string;
    link: string;
    /** The query parameters that tell one job from another. */
    idParams: string[];
    publishDate?: string;
    salaryRange?: string;
    jobType?: string;
}

export interface JobPosting {
    identity: string;
    title: string;
    url: string;
    publishDate?: string;
    salaryRange?: string;
    jobType?: JobType;
}

/** The URL of a job without the parameters that do not identify it (a site changes its tracking ones). */
export function jobIdentity(url: string, idParams: string[]): string {
    const { origin, pathname, searchParams, hash } = new URL(url);
    const kept = new URLSearchParams([...searchParams].filter(([name]) => idParams.includes(name)));
    kept.sort();
    const query = kept.size ? `?${kept}` : "";
    return `${origin}${pathname}${query}${/^#[/!]/.test(hash) ? hash : ""}`;
}

const NOT_REMOTE = /(^|\s)(no|not|non|sem|sin|não)[\s-]+remot/;
const MIXED = /hybrid|h[íi]brid|mixed|mixto|misto/;
const REMOTE = /remot[aeo]|home[\s-]?office|teletrabaj|teletrabalh/;
const ON_SITE = /on[\s-]?site|in[\s-](office|person)|presencial/;

/** English, Portuguese and Spanish. Undefined when the text is not clear. */
export function classifyJobType(text: string): JobType | undefined {
    const lower = text.toLowerCase();
    if (NOT_REMOTE.test(lower)) return undefined;
    const remote = REMOTE.test(lower);
    const onSite = ON_SITE.test(lower);
    if (MIXED.test(lower) || (remote && onSite)) return "mixed";
    if (remote) return "remote";
    return onSite ? "on-site" : undefined;
}
