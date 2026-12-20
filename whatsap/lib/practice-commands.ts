// lib/practice-commands.ts
//
// Carries out a story or pitch command for one chat and words the reply. bot.ts only sends it. No reply (undefined)
// means the message was not a command after all and belongs to an agent.

import { defaultTitle, findPieces, looksLikeSentence, PRACTICE, type PracticeCommand } from "./practice-rules.ts";
import { deletePiece, listPieces, readLastGraded, savePiece, type SavedPiece } from "./practice-store.ts";

const listLine = (s: SavedPiece, n: number): string =>
    `${n}. ${s.title} — ${s.score ? `${s.score}/10` : "not reviewed"}, ${s.savedAt.slice(0, 10)} (${s.source})`;

export function handlePracticeCommand(
    cmd: PracticeCommand,
    device: string,
    chatId: string,
    now: Date = new Date(),
    baseDir = "devices"
): string | undefined {
    const { noun, plural, coach, minWords } = PRACTICE[cmd.practiceKind];
    const keep = (s: Parameters<typeof savePiece>[3]): string => {
        const { saved, alreadySaved } = savePiece(device, chatId, cmd.practiceKind, s, now, baseDir);
        const number = listPieces(device, chatId, cmd.practiceKind, baseDir).findIndex((x) => x.file === saved.file) + 1;
        return alreadySaved ? `Already saved as ${noun} ${number}: "${saved.title}".` : `Saved "${saved.title}" as ${noun} ${number}.`;
    };

    if (cmd.kind === "keep") {
        if (!cmd.text) return `Usage: @ai save this ${noun} as <name>: <${noun}>`;
        const title = cmd.name ?? defaultTitle(cmd.text);
        return keep({ title, source: "told", text: cmd.text, feedback: "" });
    }

    if (cmd.kind === "save") {
        const graded = readLastGraded(device, chatId, cmd.practiceKind, baseDir);
        if (!graded) return `No graded ${noun} to save yet. Tell the ${coach.replace("-", " ")} a ${noun} first.`;
        if (!graded.text) {
            return `I could not capture the ${noun} the coach just graded. Send it to the coach in one message (at least ${minWords} words), then save.`;
        }
        const title = cmd.name ?? graded.title ?? defaultTitle(graded.text);
        return keep({ title, source: graded.source, score: graded.score, text: graded.text, feedback: graded.feedback });
    }

    const stories = listPieces(device, chatId, cmd.practiceKind, baseDir);
    const numbered = (s: SavedPiece) => listLine(s, stories.indexOf(s) + 1);
    if (cmd.kind === "list") return stories.length === 0 ? `No saved ${plural} yet.` : stories.map(numbered).join("\n");

    if (!cmd.ref) return `Usage: @ai ${cmd.kind === "read" ? `read the ${noun}` : `delete ${noun}`} <name or number>`;
    const matches = findPieces(stories, cmd.ref);
    if (matches.length === 0 && looksLikeSentence(cmd.ref)) return undefined;
    if (matches.length === 0) return `No saved ${noun} "${cmd.ref}". Use "@ai list ${plural}".`;
    if (matches.length > 1) return `Several ${plural} match "${cmd.ref}":\n${matches.map(numbered).join("\n")}\nUse the number.`;

    const [story] = matches;
    if (cmd.kind === "read") return [`*${story.title}*`, story.text, story.feedback].filter(Boolean).join("\n\n");
    const number = stories.indexOf(story) + 1;
    deletePiece(device, chatId, cmd.practiceKind, story.file, baseDir);
    return `Deleted ${noun} ${number}: "${story.title}". Later numbers move down by one.`;
}
