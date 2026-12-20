// lib/practice-store.ts
//
// File adapter of the practice library: devices/<device>/<folder>/<chat>/ (folder per practice kind: stories,
// pitches) holds one Markdown file per saved piece and last-graded.json, the chat's last graded piece. See
// docs/superpowers/specs/2026-12-20-saved-stories-design.md and 2026-12-20-saved-pitches-design.md.

import fs from "node:fs";
import path from "node:path";
import { parseFrontmatter, parseMetadataField } from "langchain-agent-kit";
import { PRACTICE, type PracticeKind } from "./practice-rules.ts";

export type PieceSource = "told" | "built";

export interface GradedPiece {
    text: string;
    score?: string;
    feedback: string;
    source: PieceSource;
    title?: string;
    gradedAt: string;
}

export interface SavedPiece {
    file: string;
    title: string;
    source: PieceSource;
    score?: string;
    savedAt: string;
    text: string;
    feedback: string;
}

const FEEDBACK_MARKER = "\n\n<!-- feedback -->\n\n";
const LAST_GRADED = "last-graded.json";
const MAX_SLUG = 60;

function chatDir(device: string, chatId: string, practiceKind: PracticeKind, baseDir: string): string {
    // Chat ids are WhatsApp ids ("123@c.us"); anything else is neutralised so it cannot name another directory.
    const name = chatId.replace(/[^A-Za-z0-9_@.-]/g, "_").replace(/^\.+/, (dots) => "_".repeat(dots.length));
    return path.join(baseDir, device, PRACTICE[practiceKind].folder, name || "_");
}

export function recordLastGraded(device: string, chatId: string, practiceKind: PracticeKind, graded: GradedPiece, baseDir = "devices"): void {
    const dir = chatDir(device, chatId, practiceKind, baseDir);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, LAST_GRADED), JSON.stringify(graded), "utf-8");
}

export function readLastGraded(device: string, chatId: string, practiceKind: PracticeKind, baseDir = "devices"): GradedPiece | undefined {
    try {
        const parsed = JSON.parse(fs.readFileSync(path.join(chatDir(device, chatId, practiceKind, baseDir), LAST_GRADED), "utf-8"));
        // Files written before pitches existed call the text `story`.
        const { story, ...rest } = parsed ?? {};
        const text = typeof rest.text === "string" ? rest.text : story;
        return typeof text === "string" ? { ...rest, text } : undefined;
    } catch {
        return undefined;
    }
}

function readPieceFile(dir: string, file: string): SavedPiece | undefined {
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
            text: content.slice(0, at),
            feedback: content.slice(at + FEEDBACK_MARKER.length),
        };
    } catch {
        return undefined;
    }
}

/** Oldest first, so a story's number does not change when another is added. */
export function listPieces(device: string, chatId: string, practiceKind: PracticeKind, baseDir = "devices"): SavedPiece[] {
    const dir = chatDir(device, chatId, practiceKind, baseDir);
    if (!fs.existsSync(dir)) return [];
    return fs
        .readdirSync(dir)
        .filter((f) => f.endsWith(".md"))
        .map((f) => readPieceFile(dir, f))
        .filter((s): s is SavedPiece => Boolean(s))
        .sort((a, b) => a.savedAt.localeCompare(b.savedAt) || a.file.localeCompare(b.file));
}

const slugOf = (title: string): string =>
    title.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, MAX_SLUG) || "story";

export function savePiece(
    device: string,
    chatId: string,
    practiceKind: PracticeKind,
    s: Omit<SavedPiece, "file" | "savedAt">,
    now: Date = new Date(),
    baseDir = "devices"
): { saved: SavedPiece; alreadySaved: boolean } {
    const existing = listPieces(device, chatId, practiceKind, baseDir).find((x) => x.text === s.text);
    if (existing) return { saved: existing, alreadySaved: true };

    const dir = chatDir(device, chatId, practiceKind, baseDir);
    fs.mkdirSync(dir, { recursive: true });
    const title = s.title.replace(/\s+/g, " ").trim();
    const stem = `${slugOf(title)}-${now.toISOString().slice(0, 10)}`;
    let file = `${stem}.md`;
    for (let n = 2; fs.existsSync(path.join(dir, file)); n++) file = `${stem}-${n}.md`;

    const saved: SavedPiece = { ...s, title, file, savedAt: now.toISOString() };
    // The title is free text (quotes, colons), so it is written and read as a JSON string.
    const text =
        `---\ntitle: ${JSON.stringify(title)}\nsource: ${s.source}\nscore: ${s.score ?? ""}\nsaved-at: ${saved.savedAt}\n---\n` +
        s.text + FEEDBACK_MARKER + s.feedback;
    fs.writeFileSync(path.join(dir, file), text, { encoding: "utf-8", flag: "wx" });
    return { saved, alreadySaved: false };
}

export function deletePiece(device: string, chatId: string, practiceKind: PracticeKind, file: string, baseDir = "devices"): void {
    fs.rmSync(path.join(chatDir(device, chatId, practiceKind, baseDir), path.basename(file)), { force: true });
}
