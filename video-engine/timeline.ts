import type { NarratedBeat, Outro, SignOff, Storyboard, Style, Timeline } from './types.ts';

export function buildTimeline(
  beats: NarratedBeat[], board: Storyboard, size: { width: number; height: number; fps: number }, style: Style, signOff?: SignOff,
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
  let outro: Outro | undefined;
  if (signOff) {
    const { audioFile, audioMs, caption, moveMs, holdMs } = signOff;
    const durationMs = Math.max(style.leadInMs + audioMs + style.tailMs, moveMs) + holdMs;
    outro = { startMs, durationMs, voiceStartMs: startMs + style.leadInMs, audioMs, audioFile, caption, moveMs };
    startMs += durationMs;
  }
  const { width, height, fps } = size;
  return { width, height, fps, totalMs: startMs, frameCount: Math.ceil((startMs * fps) / 1000), beats: timed, outro };
}
