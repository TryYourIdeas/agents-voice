// Sounds are synthesised here, so the default soundtrack needs no licensed files.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { seededRandom } from './stage/motion.ts';
import type { Timeline } from './types.ts';

export const SAMPLE_RATE = 48000;
const MUSIC_EXTENSIONS = ['.mp3', '.wav', '.m4a', '.ogg', '.flac'];

function render(seconds: number, at: (t: number) => number): Float32Array {
  const samples = new Float32Array(Math.round(seconds * SAMPLE_RATE));
  for (let i = 0; i < samples.length; i++) samples[i] = at(i / SAMPLE_RATE);
  return samples;
}

const sine = (frequency: number, t: number) => Math.sin(2 * Math.PI * frequency * t);
/** A fast attack and a release that reaches silence at `length`. */
const envelope = (t: number, length: number, attack = 0.008) =>
  t < 0 || t > length ? 0 : Math.min(1, t / attack) * (1 - t / length) ** 2;
const note = (frequency: number, t: number, start: number, length: number) => sine(frequency, t - start) * envelope(t - start, length);

export const SFX: Record<string, () => Float32Array> = {
  appear: () => render(0.18, (t) => 0.4 * Math.sin(2 * Math.PI * (480 * t + 1400 * t * t)) * envelope(t, 0.18)),
  whoosh: () => {
    const random = seededRandom(11);
    let smooth = 0;
    return render(0.45, (t) => {
      // A low-pass filter that opens and closes over the noise.
      const open = Math.sin((t / 0.45) * Math.PI);
      smooth += (0.02 + 0.22 * open) * (random() * 2 - 1 - smooth);
      return Math.max(-1, Math.min(1, smooth * open * 1.4));
    });
  },
  alert: () => render(0.4, (t) => 0.4 * (note(740, t, 0, 0.16) + note(622, t, 0.18, 0.22))),
  success: () => render(0.55, (t) => 0.32 * (note(659.3, t, 0, 0.35) + note(987.8, t, 0.14, 0.41))),
};

const CHORDS = [
  [110, 220, 261.63, 329.63], // A minor
  [87.31, 174.61, 220, 261.63], // F
  [130.81, 196, 261.63, 329.63], // C
  [98, 196, 246.94, 293.66], // G
];
const CHORD_SECONDS = 4;
const CHORD_OVERLAP = 1;

/** A quiet pad that steps through four chords. The seed chooses the starting chord and the shimmer. */
export function synthBed(durationMs: number, seed: number): Float32Array {
  const random = seededRandom(seed);
  const start = Math.floor(random() * CHORDS.length);
  const shimmer = 0.12 + random() * 0.2;
  const swell = (age: number) => Math.max(0, Math.min(1, age / CHORD_OVERLAP, (CHORD_SECONDS + CHORD_OVERLAP - age) / CHORD_OVERLAP));
  return render(durationMs / 1000, (t) => {
    const index = Math.floor(t / CHORD_SECONDS);
    let value = 0;
    for (const chord of [index - 1, index]) {
      if (chord < 0) continue;
      const gain = swell(t - chord * CHORD_SECONDS);
      if (!gain) continue;
      for (const frequency of CHORDS[(chord + start) % CHORDS.length]) {
        value += gain * (sine(frequency, t) + 0.25 * sine(frequency * 2.003, t));
      }
    }
    return value * 0.028 * (0.85 + 0.15 * sine(shimmer, t));
  });
}

/** Every cue sound of the timeline, placed on one track. */
export function sfxTrack(timeline: Timeline): Float32Array {
  const track = new Float32Array(Math.ceil((timeline.totalMs / 1000) * SAMPLE_RATE));
  for (const beat of timeline.beats) {
    for (const cue of beat.storyboard.cues) {
      if (!cue.sound) continue;
      const make = SFX[cue.sound];
      if (!make) throw new Error(`Unknown sound "${cue.sound}"`);
      const offset = Math.round(((beat.startMs + cue.at * beat.durationMs) / 1000) * SAMPLE_RATE);
      make().forEach((value, i) => {
        if (offset + i < track.length) track[offset + i] = Math.max(-1, Math.min(1, track[offset + i] + value));
      });
    }
  }
  return track;
}

export function encodeWav(samples: Float32Array, sampleRate: number): Buffer {
  const wav = Buffer.alloc(44 + samples.length * 2);
  wav.write('RIFF', 0, 'latin1');
  wav.writeUInt32LE(36 + samples.length * 2, 4);
  wav.write('WAVEfmt ', 8, 'latin1');
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); // PCM
  wav.writeUInt16LE(1, 22); // mono
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36, 'latin1');
  wav.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((value, i) => wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, value)) * 32767), 44 + i * 2));
  return wav;
}

export function seedNumber(seed: string): number {
  return createHash('sha256').update(seed).digest().readUInt32LE(0);
}

export function chooseMusic(dir: string, seed: string): string | null {
  if (!fs.existsSync(dir)) return null;
  const files = fs.readdirSync(dir).filter((name) => MUSIC_EXTENSIONS.includes(path.extname(name).toLowerCase())).sort();
  return files.length ? path.join(dir, files[seedNumber(seed) % files.length]) : null;
}
