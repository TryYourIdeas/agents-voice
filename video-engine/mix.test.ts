import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadVideoConfig } from './config.ts';
import { sampleTimeline } from './fixtures/sample.ts';
import { addMusicAndSound, addVoice } from './mix.ts';
import type { NarratedBeat, Timeline } from './types.ts';

const config = loadVideoConfig();
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'mix-'));
const ff = (...args: string[]) => execFileSync('ffmpeg', ['-y', '-v', 'error', ...args]);
const lavfi = (file: string, source: string) => { ff('-f', 'lavfi', '-i', source, file); return file; };
const probe = (file: string) => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]).toString());

/** Level in dB of one part of a file, optionally only below 300 Hz. */
function level(file: string, field: 'mean' | 'max', from?: number, length?: number, lowOnly = false): number {
  const cut = from === undefined ? [] : ['-ss', String(from), '-t', String(length)];
  const filter = `${lowOnly ? 'lowpass=f=300,lowpass=f=300,' : ''}volumedetect`;
  const out = spawnSync('ffmpeg', ['-hide_banner', ...cut, '-i', file, '-vn', '-af', filter, '-f', 'null', '-']).stderr.toString();
  return Number(out.match(new RegExp(`${field}_volume: (-?[\\d.]+) dB`))![1]);
}

/** Three 2-second beats. Only the middle one has a voice (a loud 2 kHz tone); the others are silent. */
function setup() {
  const dir = temp();
  const beats: NarratedBeat[] = ['hook', 'flow', 'talk'].map((id, i) => ({
    id, role: 'hook', narration: 'x', visualIntent: 'x', audioMs: 2000,
    audioFile: lavfi(path.join(dir, `${id}.wav`), i === 1 ? 'sine=frequency=2000:sample_rate=24000:duration=2,volume=6' : 'anullsrc=r=24000:cl=mono:d=2'),
  }));
  const timeline: Timeline = sampleTimeline(config, { width: 64, height: 64, fps: 10 }, beats);
  const video = path.join(dir, 'silent.mp4');
  ff('-f', 'lavfi', '-i', `color=c=navy:s=64x64:r=10`, '-frames:v', String(timeline.frameCount), '-pix_fmt', 'yuv420p', '-c:v', 'libx264', video);
  return { dir, beats, timeline, video };
}

describe('addMusicAndSound', () => {
  it.each([['shorter', 1], ['longer', 30]])('fits %s music to the video length', async (_name, seconds) => {
    const { dir, timeline } = setup();
    const music = path.join(dir, 'music');
    fs.mkdirSync(music);
    lavfi(path.join(music, 'song.wav'), `sine=frequency=200:duration=${seconds}`);
    const bed = await addMusicAndSound(timeline, music, 'seed', dir);
    expect(Math.abs(Number(probe(bed).format.duration) * 1000 - timeline.totalMs)).toBeLessThan(100);
    expect(level(bed, 'mean', 4, 1, true)).toBeGreaterThan(-50);
  });

  it('synthesises a bed when there is no music', async () => {
    const { dir, timeline } = setup();
    const bed = await addMusicAndSound(timeline, path.join(dir, 'none'), 'seed', dir);
    expect(Math.abs(Number(probe(bed).format.duration) * 1000 - timeline.totalMs)).toBeLessThan(100);
    expect(level(bed, 'max')).toBeGreaterThan(-30);
  });

  it('names a music file it cannot read', async () => {
    const { timeline } = setup();
    const music = temp();
    fs.writeFileSync(path.join(music, 'broken.mp3'), 'not audio');
    const work = temp();
    await expect(addMusicAndSound(timeline, music, 'seed', work)).rejects.toThrow(/broken\.mp3/);
    expect(fs.readdirSync(work).filter((f) => f.startsWith('bed'))).toEqual([]);
  });
});

describe('addVoice', () => {
  async function mixed() {
    const parts = setup();
    const music = path.join(parts.dir, 'music');
    fs.mkdirSync(music);
    lavfi(path.join(music, 'song.wav'), 'sine=frequency=200:duration=30');
    for (const beat of parts.timeline.beats) beat.storyboard.cues = [];
    const bed = await addMusicAndSound(parts.timeline, music, 'seed', parts.dir);
    const out = path.join(parts.dir, 'final.mp4');
    await addVoice(parts.video, bed, parts.timeline, parts.beats, out);
    return { ...parts, bed, out };
  }

  it('keeps the picture, adds one AAC track of the same length and does not clip', async () => {
    const { out, video, timeline } = await mixed();
    const result = probe(out);
    expect(result.streams.map((s: any) => s.codec_name).sort()).toEqual(['aac', 'h264']);
    for (const stream of result.streams) expect(Math.abs(Number(stream.duration) * 1000 - timeline.totalMs)).toBeLessThanOrEqual(100);
    const frames = (file: string) => execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-map', '0:v', '-f', 'framemd5', '-']).toString();
    expect(frames(out)).toBe(frames(video));
    expect(level(out, 'max')).toBeLessThanOrEqual(-0.5);
    // A pure tone at the target loudness peaks far lower than speech does; this only guards against near-silence.
    expect(level(out, 'max')).toBeGreaterThan(-20);
  }, 60000);

  it('lowers the music while the voice speaks', async () => {
    const { out, timeline } = await mixed();
    const voice = timeline.beats[1];
    const during = level(out, 'mean', voice.voiceStartMs / 1000 + 0.6, 1, true);
    const before = level(out, 'mean', 1.0, 1, true);
    expect(before - during).toBeGreaterThan(6);
  }, 60000);

  it('speaks the sign-off after the last beat', async () => {
    const parts = setup();
    for (const beat of parts.timeline.beats) beat.storyboard.cues = [];
    const startMs = parts.timeline.totalMs;
    const audioFile = lavfi(path.join(parts.dir, 'outro.wav'), 'sine=frequency=3000:sample_rate=24000:duration=1,volume=6');
    parts.timeline.outro = { startMs, durationMs: 2000, voiceStartMs: startMs + 150, audioMs: 1000, audioFile, caption: 'c', moveMs: 500 };
    parts.timeline.totalMs += 2000;
    parts.timeline.frameCount += 20;
    ff('-f', 'lavfi', '-i', 'color=c=navy:s=64x64:r=10', '-frames:v', String(parts.timeline.frameCount), '-pix_fmt', 'yuv420p', '-c:v', 'libx264', parts.video);
    const bed = await addMusicAndSound(parts.timeline, path.join(parts.dir, 'none'), 'seed', parts.dir);
    const out = path.join(parts.dir, 'final.mp4');
    await addVoice(parts.video, bed, parts.timeline, parts.beats, out);
    // The tone is far louder than the music alone.
    expect(level(out, 'mean', startMs / 1000 + 0.3, 0.6)).toBeGreaterThan(-24);
  }, 60000);

  it('leaves no video behind when mixing fails', async () => {
    const { dir, video, timeline, beats } = setup();
    const out = path.join(dir, 'final.mp4');
    await expect(addVoice(video, path.join(dir, 'missing-bed.wav'), timeline, beats, out)).rejects.toThrow(/missing-bed/);
    expect(fs.readdirSync(dir).filter((f) => f.startsWith('final'))).toEqual([]);
  });
});
