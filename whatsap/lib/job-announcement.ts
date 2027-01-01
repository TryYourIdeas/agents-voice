// The text of a job announcement. Code writes it, not an agent: every value comes from a web page.

import type { Recipient } from "./chat-list.ts";

export interface AnnouncedPosting {
    title: string;
    url: string;
    publishDate?: string;
    salaryRange?: string;
    jobType?: string;
}

export interface WatchedPage {
    title: string;
    url: string;
}

const MAX_LINE_CHARS = 200;

/** One line of page text. A message that starts like a request would be read by the bot as one. */
function line(text: string): string {
    const clean = text.replace(/\s+/g, " ").trim();
    return (/^(@ai|!ping)/i.test(clean) ? `Job: ${clean}` : clean).slice(0, MAX_LINE_CHARS);
}

export function jobMessage(job: AnnouncedPosting): string {
    return [
        line(job.title),
        job.jobType && line(job.jobType),
        job.salaryRange && `Salary: ${line(job.salaryRange)}`,
        job.publishDate && `Published: ${line(job.publishDate)}`,
        job.url,
    ]
        .filter(Boolean)
        .join("\n");
}

export function newJobsEmail(page: WatchedPage, jobs: AnnouncedPosting[]): { subject: string; text: string } {
    return {
        subject: `${jobs.length} new ${jobs.length === 1 ? "job" : "jobs"}: ${line(page.title)}`,
        text: `${jobs.map(jobMessage).join("\n\n")}\n\nWatched page: ${page.url}`,
    };
}

export function warningEmail(page: WatchedPage, reason: string): { subject: string; text: string } {
    return {
        subject: `Job watch not working: ${line(page.title)}`,
        text: `The last checks of this page failed: ${line(reason)}\n\n${page.url}`,
    };
}

/** `wanted` is a chat id or an exact name. Nothing is guessed: two chats with one name is an error. */
export function findJobsChat(chats: Recipient[], wanted: string): Recipient {
    const byId = chats.find((chat) => chat.id === wanted);
    if (byId) return byId;
    const name = wanted.trim().toLowerCase();
    const found = chats.filter((chat) => chat.name.trim().toLowerCase() === name);
    if (found.length === 1) return found[0];
    if (!found.length) throw new Error(`There is no chat '${wanted}'.`);
    throw new Error(`There are ${found.length} chats named '${wanted}'. Set JOBS_CHAT to the chat id: ${found.map((c) => c.id).join(", ")}`);
}
