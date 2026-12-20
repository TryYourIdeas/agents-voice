// lib/practice-capture.ts
//
// Notes the story a story-coach reply has just graded, so the user can save it. Done in code from the user's
// own message, so the words are kept exactly and no model step can be forgotten.

import { extractTold, gradeTable, parseGradeScore, PRACTICE, type PracticeKind } from "./practice-rules.ts";
import { readLastGraded, recordLastGraded } from "./practice-store.ts";

/** Never throws: failing to note a story must not lose the coach's reply. */
export function recordCoachReply(
    practiceKind: PracticeKind,
    device: string,
    localThreadId: string,
    message: string,
    reply: string,
    o: { quotedByCoach?: boolean; userMessage?: string; now?: Date; baseDir?: string } = {}
): void {
    // Scheduled check-ins have no user message; review threads hold the story-builder's drafts.
    if (localThreadId.startsWith("scheduled:") || localThreadId.endsWith(`:${PRACTICE[practiceKind].noun}-review`)) return;
    try {
        const score = parseGradeScore(reply);
        if (score === undefined) return;
        const previous = readLastGraded(device, localThreadId, practiceKind, o.baseDir);
        const table = gradeTable(reply);
        if (previous?.text && table && gradeTable(previous.feedback) === table) return;
        // A new grade with no usable story is noted as such (empty), so `save` cannot keep an older one instead.
        const text = extractTold(o.userMessage ?? message, practiceKind, { quotedByCoach: o.quotedByCoach }) ?? "";
        recordLastGraded(device, localThreadId, practiceKind, { text, score, feedback: reply, source: "told", gradedAt: (o.now ?? new Date()).toISOString() }, o.baseDir);
    } catch (err) {
        console.error(`[${device}] [stories] could not record the graded story:`, err);
    }
}
