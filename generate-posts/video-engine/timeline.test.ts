import { describe, expect, it } from 'vitest';
import { loadVideoConfig } from './config.ts';
import { BEATS, storyboard } from './fixtures/storyboard.ts';
import { buildTimeline } from './timeline.ts';

const config = loadVideoConfig();

describe('buildTimeline', () => {
  it('lays beats end to end around their narration', () => {
    const board = storyboard();
    const timeline = buildTimeline(BEATS.slice(0, 2), { beats: board.beats.slice(0, 2) }, { width: 1080, height: 1920, fps: 30 }, config.style);
    expect(timeline).toMatchObject({ width: 1080, height: 1920, fps: 30, totalMs: 3800, frameCount: 114 });
    expect(timeline.beats[0]).toMatchObject({ startMs: 0, durationMs: 1400, voiceStartMs: 150, audioMs: 1000, narration: 'Narration 0' });
    expect(timeline.beats[1]).toMatchObject({ startMs: 1400, durationMs: 2400, voiceStartMs: 1550, audioMs: 2000 });
    expect(timeline.beats[1].storyboard).toEqual(board.beats[1]);
  });

  it('adds the sign-off after the last beat, long enough for the voice and the logo', () => {
    const board = { beats: storyboard().beats.slice(0, 2) };
    const signOff = { audioFile: 'a.wav', audioMs: 2600, caption: 'Follow us.', spoken: 'Follow us.', moveMs: 1200, holdMs: 900 };
    const timeline = buildTimeline(BEATS.slice(0, 2), board, { width: 2, height: 2, fps: 10 }, config.style, signOff);
    expect(timeline.outro).toMatchObject({ startMs: 3800, durationMs: 150 + 2600 + 250 + 900, voiceStartMs: 3950, audioMs: 2600, audioFile: 'a.wav', caption: 'Follow us.', moveMs: 1200 });
    expect(timeline.totalMs).toBe(3800 + 3900);
    expect(timeline.frameCount).toBe(77);
    // A very short sign-off still waits for the logo to arrive.
    const quick = buildTimeline(BEATS.slice(0, 2), board, { width: 2, height: 2, fps: 10 }, config.style, { ...signOff, audioMs: 100 });
    expect(quick.outro!.durationMs).toBe(1200 + 900);
  });

  it('rounds a partial last frame up', () => {
    const beats = [{ ...BEATS[0], audioMs: 1001 }];
    const timeline = buildTimeline(beats, { beats: storyboard().beats.slice(0, 1) }, { width: 2, height: 2, fps: 30 }, config.style);
    expect(timeline.frameCount).toBe(43);
  });

  it('rejects a storyboard that does not match the narration', () => {
    expect(() => buildTimeline(BEATS, { beats: storyboard().beats.slice(0, 2) }, { width: 2, height: 2, fps: 30 }, config.style)).toThrow(/b2/);
  });
});
