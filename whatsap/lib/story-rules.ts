// lib/story-rules.ts
//
// The pure rules of the story library: which messages are story commands, which coach replies are grades, what
// part of a message is the user's story, and how a saved story is picked by number or name. No file system,
// WhatsApp or LangChain here. See docs/superpowers/specs/2026-12-20-saved-stories-design.md.

import { QUOTE_MARKER } from "./quoted-text.ts";

export type StoryCommand =
    | { kind: "save"; name?: string }
    | { kind: "list" }
    | { kind: "read"; ref: string }
    | { kind: "delete"; ref: string }; // ref "" = not given

const MIN_STORY_WORDS = 30;
const TITLE_WORDS = 6;

/** A name or number as typed on a phone: no closing punctuation, no surrounding quotes. */
const tidy = (text: string): string =>
    text.trim().replace(/[.!]+$/, "").replace(/^["'“‘]+|["'”’]+$/g, "").trim();

export function parseStoryCommand(request: string): StoryCommand | undefined {
    const text = request.trim();
    const save = text.match(/^save\s+(?:the\s+|my\s+)?last\s+(?:graded\s+)?story(?:\s+as\s+(.+?))?\s*[.!]*$/i);
    if (save) return { kind: "save", name: (save[1] && tidy(save[1])) || undefined };
    if (/^list\s+(?:the\s+|my\s+)?(?:saved\s+)?stories\s*[.!]*$/i.test(text)) return { kind: "list" };
    const byRef = text.match(/^(read|delete)\s+(?:the\s+|my\s+)?story(?:\s+([\s\S]*?))?\s*[.!]*$/i);
    if (byRef) return { kind: byRef[1].toLowerCase() as "read" | "delete", ref: tidy(byRef[2] ?? "") };
    return undefined;
}

/** The overall score of a coach reply, or undefined when the reply is not a grade (e.g. a follow-up answer). */
export function parseGradeScore(reply: string): string | undefined {
    if (!/^\s*\|\s*\**hook\**\s*\|/im.test(reply)) return undefined;
    for (const line of reply.split("\n")) {
        if (!/overall/i.test(line)) continue;
        const scores = [...line.matchAll(/(\d{1,2}(?:\.\d+)?)\s*\/\s*10\b/g)];
        if (scores.length > 0) return scores[scores.length - 1][1];
    }
    return undefined;
}

const wordCount = (text: string): number => text.split(/\s+/).filter(Boolean).length;

/**
 * The story in a message the coach graded: the user's own words, or else the longer text they replied to.
 * Text the coach wrote (a prompt, earlier feedback) is never a story.
 */
export function extractStory(message: string, o: { quotedByCoach?: boolean } = {}): string | undefined {
    const at = message.indexOf(QUOTE_MARKER);
    const own = (at === -1 ? message : message.slice(0, at)).trim();
    if (wordCount(own) >= MIN_STORY_WORDS) return own;
    if (at === -1 || o.quotedByCoach) return undefined;
    const quoted = message.slice(at + QUOTE_MARKER.length).trim();
    if (wordCount(quoted) < MIN_STORY_WORDS || parseGradeScore(quoted) !== undefined) return undefined;
    return quoted;
}

/** By 1-based number, else exact name, else every name containing the text. */
export function findStories<T extends { title: string }>(stories: T[], ref: string): T[] {
    const wanted = ref.trim().toLowerCase();
    if (!wanted) return [];
    const number = wanted.match(/^#?(\d+)$/);
    if (number) {
        const story = stories[Number(number[1]) - 1];
        return story ? [story] : [];
    }
    const exact = stories.filter((s) => s.title.toLowerCase() === wanted);
    return exact.length > 0 ? exact : stories.filter((s) => s.title.toLowerCase().includes(wanted));
}

export function defaultTitle(story: string): string {
    return story.split(/\s+/).filter(Boolean).slice(0, TITLE_WORDS).join(" ");
}
