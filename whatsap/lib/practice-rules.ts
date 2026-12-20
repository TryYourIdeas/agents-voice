// lib/practice-rules.ts
//
// The pure rules of the story library: which messages are story commands, which coach replies are grades, what
// part of a message is the user's story, and how a saved story is picked by number or name. No file system,
// WhatsApp or LangChain here. See docs/superpowers/specs/2026-12-20-saved-stories-design.md.

import { QUOTE_MARKER } from "./quoted-text.ts";

/** What a saved piece is: a story told to the story coach, a pitch told to the pitch coach. */
export type PracticeKind = "story" | "pitch";

export const PRACTICE: Record<PracticeKind, { coach: string; folder: string; noun: string; plural: string; minWords: number }> = {
    story: { coach: "story-coach", folder: "stories", noun: "story", plural: "stories", minWords: 30 },
    pitch: { coach: "pitch-coach", folder: "pitches", noun: "pitch", plural: "pitches", minWords: 20 },
};

export function practiceKindOfCoach(agentName: string): PracticeKind | undefined {
    return (Object.keys(PRACTICE) as PracticeKind[]).find((k) => PRACTICE[k].coach === agentName);
}

export type PracticeCommand = { practiceKind: PracticeKind } & (
    | { kind: "save"; name?: string }
    | { kind: "list" }
    | { kind: "read"; ref: string }
    | { kind: "delete"; ref: string } // ref "" = not given
    | { kind: "keep"; name?: string; text: string } // the user's own text, no grade; text "" = not given
);

const TITLE_WORDS = 6;

/** A name or number as typed on a phone: no closing punctuation, no surrounding quotes. */
const tidy = (text: string): string =>
    text.trim().replace(/[.!]+$/, "").replace(/^["'“‘]+|["'”’]+$/g, "").trim();

// "save this story as <name>: <story>". The text starts after ":", "this is the story:" or a new line.
const KEEP =
    /^save\s+(?:this|my|the\s+following)\s+(story|pitch)(?:\s+as\s+([^:\n]+?))?(?:\s*:|\s*\n|\s+this\s+is\s+the\s+(?:story|pitch)\s*:)([\s\S]*)$/i;
const KEEP_WITHOUT_TEXT = /^save\s+(?:this|the\s+following)\s+(story|pitch)(?:\s+as\s+(.+?))?\s*[.!]*$/i;
const SAVE = /^save\s+(?:the\s+|my\s+)?last\s+(?:graded\s+)?(story|pitch)(?:\s+as\s+(.+?))?\s*[.!]*$/i;
const LIST = /^list\s+(?:the\s+|my\s+)?(?:saved\s+)?(stories|pitches)\s*[.!]*$/i;
const BY_REF = /^(read|delete)\s+(?:the\s+|my\s+)?(story|pitch)(?:\s+(.*?))?\s*[.!]*$/i;

/** "story"/"stories" → story, "pitch"/"pitches" → pitch. */
const kindOfWord = (word: string): PracticeKind => (word.toLowerCase().startsWith("pitch") ? "pitch" : "story");

export function parsePracticeCommand(request: string): PracticeCommand | undefined {
    const keep = request.trim().match(KEEP);
    if (keep) return { practiceKind: kindOfWord(keep[1]), kind: "keep", name: (keep[2] && tidy(keep[2])) || undefined, text: keep[3].trim() };
    const text = request.trim().replace(/[,\s]+please\s*[.!]*$/i, "");
    // A command is one line; anything longer is a message for an agent (often a story).
    if (text.includes("\n")) return undefined;
    const bare = text.match(KEEP_WITHOUT_TEXT);
    if (bare && !(bare[2] && wordCount(bare[2]) > 4)) {
        return { practiceKind: kindOfWord(bare[1]), kind: "keep", name: (bare[2] && tidy(bare[2])) || undefined, text: "" };
    }
    const save = text.match(SAVE);
    if (save) return { practiceKind: kindOfWord(save[1]), kind: "save", name: (save[2] && tidy(save[2])) || undefined };
    const list = text.match(LIST);
    if (list) return { practiceKind: kindOfWord(list[1]), kind: "list" };
    const byRef = text.match(BY_REF);
    if (byRef) return { practiceKind: kindOfWord(byRef[2]), kind: byRef[1].toLowerCase() as "read" | "delete", ref: tidy(byRef[3] ?? "") };
    return undefined;
}

/**
 * True when what follows "read/delete story" is a sentence rather than a name ("and tell me what you think").
 * Only asked once no saved story matched it, so a story really called that is still found.
 */
export function looksLikeSentence(ref: string): boolean {
    return /^(and|but|or|then|so|deck|about)\b/i.test(ref) || (!/^#?\d+$/.test(ref) && wordCount(ref) > 4);
}

// "| Hook |", also numbered, bolded or decorated: "| **1. Hook** 🎣 |"
const HOOK_ROW = /^\s*\|[\s\d.)*_]*hook\b[^|\n]*\|/im;
const SCORE = /(\d{1,2}(?:\.\d+)?)\s*\/\s*10\b/;

/** The overall score of a coach reply, or undefined when the reply is not a grade (e.g. a follow-up answer). */
export function parseGradeScore(reply: string): string | undefined {
    if (!HOOK_ROW.test(reply)) return undefined;
    const lines = reply.split("\n").map((l) => l.replace(/[*_]/g, "")).filter((l) => /overall/i.test(l));
    // The score line starts with "Overall"; other mentions ("overall, your hook (5/10)…") come second.
    const scoreLine = (l: string) => /^[\s#>|-]*overall(\s+score)?\s*[:|=-]/i.test(l);
    for (const line of [...lines.filter(scoreLine), ...lines.filter((l) => !scoreLine(l))]) {
        const after = line.slice(line.search(/overall/i));
        // "6/10 → 8/10": the score after the arrow is the current one.
        const current = after.split(/→|->/).pop()!;
        const score = current.match(SCORE) ?? after.match(SCORE);
        if (score) return score[1];
    }
    return undefined;
}

/** The table rows of a grade. A follow-up answer that repeats a table has the same rows: it is not a new grade. */
export function gradeTable(reply: string): string {
    return reply
        .split("\n")
        .filter((l) => l.trim().startsWith("|") && SCORE.test(l))
        .map((l) => l.replace(/[\s*_]/g, ""))
        .join("\n");
}

const wordCount = (text: string): number => text.split(/\s+/).filter(Boolean).length;

/**
 * The story in a message the coach graded: the user's own words, or else the longer text they replied to.
 * Text the coach wrote (a prompt, earlier feedback) is never a story.
 */
export function extractTold(message: string, practiceKind: PracticeKind, o: { quotedByCoach?: boolean } = {}): string | undefined {
    const minWords = PRACTICE[practiceKind].minWords;
    const at = message.indexOf(QUOTE_MARKER);
    const own = (at === -1 ? message : message.slice(0, at)).trim();
    if (wordCount(own) >= minWords) return own;
    if (at === -1 || o.quotedByCoach) return undefined;
    const quoted = message.slice(at + QUOTE_MARKER.length).trim();
    if (wordCount(quoted) < minWords || parseGradeScore(quoted) !== undefined) return undefined;
    return quoted;
}

/** By 1-based number, else exact name, else every name containing the text. */
export function findPieces<T extends { title: string }>(stories: T[], ref: string): T[] {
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
