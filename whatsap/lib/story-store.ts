// lib/story-store.ts
//
// File adapter of the story library: devices/<device>/stories/<chat>/ holds one Markdown file per saved story
// and last-graded.json, the chat's last graded story. See
// docs/superpowers/specs/2026-12-20-saved-stories-design.md.

import fs from "node:fs";
import path from "node:path";
import { parseFrontmatter, parseMetadataField } from "langchain-agent-kit";

export type StorySource = "told" | "built";

export interface GradedStory {
    story: string;
    score?: string;
    feedback: string;
    source: StorySource;
    title?: string;
    gradedAt: string;
}

export interface SavedStory {
    file: string;
    title: string;
    source: StorySource;
    score?: string;
    savedAt: string;
    story: string;
    feedback: string;
}

const FEEDBACK_MARKER = "\n\n<!-- feedback -->\n\n";
const LAST_GRADED = "last-graded.json";
const MAX_SLUG = 60;

function chatDir(device: string, chatId: string, baseDir: string): string {
    // Chat ids are WhatsApp ids ("123@c.us"); anything else is neutralised so it cannot name another directory.
    const name = chatId.replace(/[^A-Za-z0-9_@.-]/g, "_").replace(/^\.+/, (dots) => "_".repeat(dots.length));
    return path.join(baseDir, device, "stories", name || "_");
}

export function recordLastGraded(device: string, chatId: string, graded: GradedStory, baseDir = "devices"): void {
    const dir = chatDir(device, chatId, baseDir);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, LAST_GRADED), JSON.stringify(graded), "utf-8");
}

export function readLastGraded(device: string, chatId: string, baseDir = "devices"): GradedStory | undefined {
    try {
        const parsed = JSON.parse(fs.readFileSync(path.join(chatDir(device, chatId, baseDir), LAST_GRADED), "utf-8"));
        return typeof parsed?.story === "string" ? parsed : undefined;
    } catch {
        return undefined;
    }
}

function readStoryFile(dir: string, file: string): SavedStory | undefined {
    try {
        const { metadata, content } = parseFrontmatter(fs.readFileSync(path.join(dir, file), "utf-8"));
        const at = content.lastIndexOf(FEEDBACK_MARKER);
        if (at === -1) return undefined;
        return {
            file,
            title: JSON.parse(metadata.match(/^title: (.*)$/m)![1]),
            source: parseMetadataField(metadata, "source") === "built" ? "built" : "told",
            score: parseMetadataField(metadata, "score") || undefined,
            savedAt: parseMetadataField(metadata, "saved-at") || "",
            story: content.slice(0, at),
            feedback: content.slice(at + FEEDBACK_MARKER.length),
        };
    } catch {
        return undefined;
    }
}

/** Oldest first, so a story's number does not change when another is added. */
export function listStories(device: string, chatId: string, baseDir = "devices"): SavedStory[] {
    const dir = chatDir(device, chatId, baseDir);
    if (!fs.existsSync(dir)) return [];
    return fs
        .readdirSync(dir)
        .filter((f) => f.endsWith(".md"))
        .map((f) => readStoryFile(dir, f))
        .filter((s): s is SavedStory => Boolean(s))
        .sort((a, b) => a.savedAt.localeCompare(b.savedAt) || a.file.localeCompare(b.file));
}

const slugOf = (title: string): string =>
    title.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, MAX_SLUG) || "story";

export function saveStory(
    device: string,
    chatId: string,
    s: Omit<SavedStory, "file" | "savedAt">,
    now: Date = new Date(),
    baseDir = "devices"
): { saved: SavedStory; alreadySaved: boolean } {
    const existing = listStories(device, chatId, baseDir).find((x) => x.story === s.story);
    if (existing) return { saved: existing, alreadySaved: true };

    const dir = chatDir(device, chatId, baseDir);
    fs.mkdirSync(dir, { recursive: true });
    const title = s.title.replace(/\s+/g, " ").trim();
    const stem = `${slugOf(title)}-${now.toISOString().slice(0, 10)}`;
    let file = `${stem}.md`;
    for (let n = 2; fs.existsSync(path.join(dir, file)); n++) file = `${stem}-${n}.md`;

    const saved: SavedStory = { ...s, title, file, savedAt: now.toISOString() };
    // The title is free text (quotes, colons), so it is written and read as a JSON string.
    const text =
        `---\ntitle: ${JSON.stringify(title)}\nsource: ${s.source}\nscore: ${s.score ?? ""}\nsaved-at: ${saved.savedAt}\n---\n` +
        s.story + FEEDBACK_MARKER + s.feedback;
    fs.writeFileSync(path.join(dir, file), text, { encoding: "utf-8", flag: "wx" });
    return { saved, alreadySaved: false };
}

export function deleteStory(device: string, chatId: string, file: string, baseDir = "devices"): void {
    fs.rmSync(path.join(chatDir(device, chatId, baseDir), path.basename(file)), { force: true });
}
