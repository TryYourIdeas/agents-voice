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

const TRACKING = /^(utm_.*|trk|tracking_?id|ref|ref_?id|gclid|fbclid|position|page_?num)$/i;

/**
 * The URL of a job without the parameters that do not identify it (a site changes its tracking ones). When none
 * of the named ones is there, all but the known tracking ones stay: a job announced again is better than a job
 * that is never announced.
 */
export function jobIdentity(url: string, idParams: string[]): string {
    const { origin, pathname, searchParams, hash } = new URL(url);
    const params = [...searchParams];
    const named = params.filter(([name]) => idParams.includes(name));
    const kept = new URLSearchParams(named.length ? named : params.filter(([name]) => !TRACKING.test(name)));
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
