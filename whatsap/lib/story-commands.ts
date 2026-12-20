// lib/story-commands.ts
//
// Carries out a story command for one chat and words the reply. bot.ts only sends it. No reply (undefined)
// means the message was not a command after all and belongs to an agent.

import { defaultTitle, findStories, looksLikeSentence, type StoryCommand } from "./story-rules.ts";
import { deleteStory, listStories, readLastGraded, saveStory, type SavedStory } from "./story-store.ts";

const listLine = (s: SavedStory, n: number): string =>
    `${n}. ${s.title} — ${s.score ? `${s.score}/10` : "not reviewed"}, ${s.savedAt.slice(0, 10)} (${s.source})`;

export function handleStoryCommand(
    cmd: StoryCommand,
    device: string,
    chatId: string,
    now: Date = new Date(),
    baseDir = "devices"
): string | undefined {
    if (cmd.kind === "save") {
        const graded = readLastGraded(device, chatId, baseDir);
        if (!graded) return "No graded story to save yet. Tell the story coach a story first.";
        if (!graded.story) {
            return "I could not capture the story the coach just graded. Send it to the coach in one message (at least 30 words), then save.";
        }
        const { saved, alreadySaved } = saveStory(
            device,
            chatId,
            { title: cmd.name ?? graded.title ?? defaultTitle(graded.story), source: graded.source, score: graded.score, story: graded.story, feedback: graded.feedback },
            now,
            baseDir
        );
        const number = listStories(device, chatId, baseDir).findIndex((s) => s.file === saved.file) + 1;
        return alreadySaved ? `Already saved as story ${number}: "${saved.title}".` : `Saved "${saved.title}" as story ${number}.`;
    }

    const stories = listStories(device, chatId, baseDir);
    const numbered = (s: SavedStory) => listLine(s, stories.indexOf(s) + 1);
    if (cmd.kind === "list") return stories.length === 0 ? "No saved stories yet." : stories.map(numbered).join("\n");

    if (!cmd.ref) return `Usage: @ai ${cmd.kind === "read" ? "read the story" : "delete story"} <name or number>`;
    const matches = findStories(stories, cmd.ref);
    if (matches.length === 0 && looksLikeSentence(cmd.ref)) return undefined;
    if (matches.length === 0) return `No saved story "${cmd.ref}". Use "@ai list stories".`;
    if (matches.length > 1) return `Several stories match "${cmd.ref}":\n${matches.map(numbered).join("\n")}\nUse the number.`;

    const [story] = matches;
    if (cmd.kind === "read") return `*${story.title}*\n\n${story.story}\n\n${story.feedback}`;
    const number = stories.indexOf(story) + 1;
    deleteStory(device, chatId, story.file, baseDir);
    return `Deleted story ${number}: "${story.title}". Later numbers move down by one.`;
}
