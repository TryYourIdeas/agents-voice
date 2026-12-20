// lib/story-capture.ts
//
// Notes the story a story-coach reply has just graded, so the user can save it. Done in code from the user's
// own message, so the words are kept exactly and no model step can be forgotten.

import { extractStory, gradeTable, parseGradeScore } from "./story-rules.ts";
import { readLastGraded, recordLastGraded } from "./story-store.ts";

/** Never throws: failing to note a story must not lose the coach's reply. */
export function recordCoachReply(
    device: string,
    localThreadId: string,
    message: string,
    reply: string,
    o: { quotedByCoach?: boolean; userMessage?: string; now?: Date; baseDir?: string } = {}
): void {
    // Scheduled check-ins have no user message; review threads hold the story-builder's drafts.
    if (localThreadId.startsWith("scheduled:") || localThreadId.endsWith(":story-review")) return;
    try {
        const score = parseGradeScore(reply);
        if (score === undefined) return;
        const previous = readLastGraded(device, localThreadId, o.baseDir);
        const table = gradeTable(reply);
        if (previous?.story && table && gradeTable(previous.feedback) === table) return;
        // A new grade with no usable story is noted as such (empty), so `save` cannot keep an older one instead.
        const story = extractStory(o.userMessage ?? message, { quotedByCoach: o.quotedByCoach }) ?? "";
        recordLastGraded(device, localThreadId, { story, score, feedback: reply, source: "told", gradedAt: (o.now ?? new Date()).toISOString() }, o.baseDir);
    } catch (err) {
        console.error(`[${device}] [stories] could not record the graded story:`, err);
    }
}
