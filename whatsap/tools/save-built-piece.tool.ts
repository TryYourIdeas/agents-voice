// tools/save-built-piece.tool.ts
//
// The story-builder's way to keep a finished story. Code, not the model, picks the file and the chat, so the
// story shows up in that chat's "list stories". Named-agent-only (namedOnlyTools in named-agents.ts).

import path from "node:path";
import { tool } from "langchain";
import { z } from "zod";
import { resolveDeviceDir } from "../lib/device-scoped-path.ts";
import { resolveThreadChat } from "../lib/thread-chat.ts";
import type { PracticeKind } from "../lib/practice-rules.ts";
import { listPieces, recordLastGraded, savePiece } from "../lib/practice-store.ts";

export function createSaveBuiltPieceTool(practiceKind: PracticeKind, baseDir = "devices") {
    return tool(
        async ({ title, theme, story, review, score: given }, config) => {
            // Models write "8/10" as often as "8".
            const score = given?.match(/\d+(\.\d+)?/)?.[0];
            const device = path.basename(resolveDeviceDir(config));
            const chat = resolveThreadChat(config?.configurable?.thread_id as string | undefined);
            // A scheduled run has no current chat: its story belongs to the chat the task delivers to.
            const chatId = (config?.configurable?.destination_chat as string | undefined) ?? ("chatId" in chat ? chat.chatId : "unfiled");
            const text = `_${theme}_\n\n${story}`;
            const now = new Date();
            const { saved } = savePiece(device, chatId, practiceKind, { title, source: "built", score, text, feedback: review }, now, baseDir);
            if (score) recordLastGraded(device, chatId, practiceKind, { title: saved.title, text, score, feedback: review, source: "built", gradedAt: now.toISOString() }, baseDir);
            const number = listPieces(device, chatId, practiceKind, baseDir).findIndex((s) => s.file === saved.file) + 1;
            return `Saved "${saved.title}" as story ${number} in this chat's saved stories.`;
        },
        {
            name: "save_built_story",
            description: "Save your finished story into the user's saved stories. Call it once, with the final version only.",
            schema: z.object({
                title: z.string().describe("The story's title"),
                theme: z.string().describe("The theme or description the story was written from, one line"),
                story: z.string().describe("The complete final story"),
                review: z.string().describe("The coach's final assessment and what improved between drafts, 2-3 lines"),
                score: z.string().optional().describe("The coach's final overall score out of 10, e.g. \"8\". Omit if the story was not reviewed."),
            }),
        }
    );
}

export const saveBuiltStoryTool = createSaveBuiltPieceTool("story");
