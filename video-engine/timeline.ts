import type { NarratedBeat, Storyboard, Style, Timeline } from './types.ts';

export function buildTimeline(
  beats: NarratedBeat[], board: Storyboard, size: { width: number; height: number; fps: number }, style: Style,
): Timeline {
  let startMs = 0;
  const timed = beats.map((beat) => {
    const storyboard = board.beats.find((b) => b.beatId === beat.id);
    if (!storyboard) throw new Error(`The storyboard has no entry for beat "${beat.id}"`);
    const durationMs = style.leadInMs + beat.audioMs + style.tailMs;
    const result = { storyboard, narration: beat.narration, startMs, durationMs, voiceStartMs: startMs + style.leadInMs, audioMs: beat.audioMs };
    startMs += durationMs;
    return result;
  });
  const { width, height, fps } = size;
  return { width, height, fps, totalMs: startMs, frameCount: Math.ceil((startMs * fps) / 1000), beats: timed };
}
