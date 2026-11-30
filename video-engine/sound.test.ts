import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadVideoConfig } from './config.ts';
import { sampleTimeline } from './fixtures/sample.ts';
import { SFX, SAMPLE_RATE, chooseMusic, encodeWav, sfxTrack, synthBed } from './sound.ts';

const config = loadVideoConfig();
const peak = (s: Float32Array) => s.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

describe('synthesis', () => {
  it('writes a valid mono 16-bit WAV', () => {
    const wav = encodeWav(new Float32Array([0, 0.5, -0.5, 2, -2]), 48000);
    expect(wav.toString('latin1', 0, 4)).toBe('RIFF');
    expect(wav.toString('latin1', 8, 12)).toBe('WAVE');
    expect(wav.readUInt16LE(22)).toBe(1);
    expect(wav.readUInt32LE(24)).toBe(48000);
    expect(wav.readUInt32LE(40)).toBe(10);
    expect(wav.length).toBe(54);
    expect([wav.readInt16LE(50), wav.readInt16LE(52)]).toEqual([32767, -32767]);
  });

  it('has every catalogue sound, audible and within range', () => {
    expect(Object.keys(SFX).sort()).toEqual([...config.catalogue.sounds].sort());
    for (const [name, make] of Object.entries(SFX)) {
      const samples = make();
      expect(peak(samples), name).toBeGreaterThan(0.1);
      expect(peak(samples), name).toBeLessThanOrEqual(1);
      expect(samples.length / SAMPLE_RATE, name).toBeLessThan(1);
    }
  });

  it('makes a repeatable background bed of the requested length', () => {
    const bed = synthBed(10000, 5);
    expect(bed.length).toBe(10 * SAMPLE_RATE);
    expect(bed).toEqual(synthBed(10000, 5));
    expect(bed).not.toEqual(synthBed(10000, 6));
    expect(peak(bed)).toBeGreaterThan(0.03);
    expect(peak(bed)).toBeLessThanOrEqual(1);
  });

  it('places each effect at its cue', () => {
    const timeline = sampleTimeline(config, { width: 270, height: 480, fps: 10 });
    for (const beat of timeline.beats) beat.storyboard.cues = [];
    const beat = timeline.beats[1];
    beat.storyboard.cues = [{ at: 0.5, target: 'page', effect: 'pulse', sound: 'alert' }];
    const track = sfxTrack(timeline);
    const first = track.findIndex((v) => Math.abs(v) > 0.001);
    const expected = ((beat.startMs + 0.5 * beat.durationMs) / 1000) * SAMPLE_RATE;
    expect(Math.abs(first - expected)).toBeLessThan(SAMPLE_RATE * 0.01);
    expect(track.length).toBe(Math.ceil((timeline.totalMs / 1000) * SAMPLE_RATE));
  });
});

describe('chooseMusic', () => {
  it('returns null without music', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'music-'));
    expect(chooseMusic(path.join(dir, 'missing'), 's')).toBeNull();
    fs.writeFileSync(path.join(dir, 'README.md'), 'x');
    expect(chooseMusic(dir, 's')).toBeNull();
  });
  it('picks the same audio file for the same seed, and uses more than one across seeds', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'music-'));
    for (const name of ['b.mp3', 'a.wav', 'c.FLAC', 'README.md']) fs.writeFileSync(path.join(dir, name), 'x');
    expect(chooseMusic(dir, 'post-1')).toBe(chooseMusic(dir, 'post-1'));
    const picked = new Set(Array.from({ length: 30 }, (_, i) => path.basename(chooseMusic(dir, `post-${i}`)!)));
    expect(picked.size).toBeGreaterThan(1);
    expect(picked.has('README.md')).toBe(false);
  });
});
