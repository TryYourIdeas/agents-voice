import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { SAMPLE_RATE, chooseMusic, encodeWav, seedNumber, sfxTrack, synthBed } from './sound.ts';
import type { NarratedBeat, Timeline } from './types.ts';

const run = promisify(execFile);
const FADE_IN_SECONDS = 0.8;
const FADE_OUT_SECONDS = 1.5;
const FORMAT = `aresample=${SAMPLE_RATE},aformat=sample_fmts=fltp:channel_layouts=stereo`;

/** Writes through a temporary file, so a failed run never leaves a partial result behind. */
async function ffmpeg(args: string[], outFile: string, what: string): Promise<void> {
  const partial = path.join(path.dirname(outFile), `partial-${path.basename(outFile)}`);
  try {
    await run('ffmpeg', ['-y', '-v', 'error', ...args, partial], { maxBuffer: 1024 * 1024 * 16 });
    fs.renameSync(partial, outFile);
  } catch (err) {
    fs.rmSync(partial, { force: true });
    const detail = (err as Error & { stderr?: string }).stderr?.trim() || (err as Error).message;
    throw new Error(`ffmpeg could not ${what}: ${detail}`);
  }
}

/** First mixing pass: background music (a chosen file or the synthesised bed) and the cue sounds. */
export async function addMusicAndSound(timeline: Timeline, musicDir: string, seed: string, workDir: string): Promise<string> {
  const seconds = timeline.totalMs / 1000;
  const sfxFile = path.join(workDir, 'sfx.wav');
  fs.writeFileSync(sfxFile, encodeWav(sfxTrack(timeline), SAMPLE_RATE));

  const chosen = chooseMusic(musicDir, seed);
  let music = chosen;
  if (!music) {
    music = path.join(workDir, 'synth-bed.wav');
    fs.writeFileSync(music, encodeWav(synthBed(timeline.totalMs, seedNumber(seed)), SAMPLE_RATE));
  }
  console.log(chosen ? `  Music: ${path.basename(chosen)}` : '  Music: synthesised background (no files in assets/music)');

  // Supplied tracks vary in loudness; the synthesised one is already quiet.
  const level = chosen ? 'loudnorm=I=-27:TP=-6:LRA=7,' : '';
  const filter =
    `[0:a]${level}${FORMAT},atrim=0:${seconds},apad=whole_dur=${seconds},` +
    `afade=t=in:d=${FADE_IN_SECONDS},afade=t=out:st=${Math.max(0, seconds - FADE_OUT_SECONDS)}:d=${FADE_OUT_SECONDS}[music];` +
    `[1:a]${FORMAT},volume=0.5[sfx];[music][sfx]amix=inputs=2:duration=first:normalize=0[out]`;
  const bed = path.join(workDir, 'bed.wav');
  try {
    await ffmpeg(
      ['-stream_loop', '-1', '-i', music, '-i', sfxFile, '-filter_complex', filter, '-map', '[out]', '-t', String(seconds), '-c:a', 'pcm_s16le'],
      bed,
      `mix the music "${music}"`,
    );
  } finally {
    fs.rmSync(sfxFile, { force: true });
    if (!chosen) fs.rmSync(music, { force: true });
  }
  return bed;
}

/** Second mixing pass: the narration over the bed, which is lowered while the voice speaks. */
export async function addVoice(
  silentVideo: string, bedWav: string, timeline: Timeline, beats: NarratedBeat[], outFile: string,
): Promise<void> {
  const seconds = timeline.frameCount / timeline.fps;
  const clips = timeline.beats.map((timed) => {
    const beat = beats.find((b) => b.id === timed.storyboard.beatId);
    if (!beat) throw new Error(`No narration for beat "${timed.storyboard.beatId}"`);
    return { file: beat.audioFile, delayMs: Math.round(timed.voiceStartMs) };
  });
  if (timeline.outro) clips.push({ file: timeline.outro.audioFile, delayMs: Math.round(timeline.outro.voiceStartMs) });
  const inputs = ['-i', silentVideo, '-i', bedWav, ...clips.flatMap((clip) => ['-i', clip.file])];
  const placed = clips.map((clip, i) => `[${i + 2}:a]aresample=${SAMPLE_RATE},adelay=${clip.delayMs}:all=1[v${i}]`);
  const filter = [
    ...placed,
    `${clips.map((_, i) => `[v${i}]`).join('')}amix=inputs=${clips.length}:duration=longest:normalize=0,` +
      `loudnorm=I=-16:TP=-2:LRA=7,${FORMAT},apad=whole_dur=${seconds},atrim=0:${seconds},asplit=2[voice][key]`,
    `[1:a]${FORMAT},apad=whole_dur=${seconds},atrim=0:${seconds}[bed]`,
    '[bed][key]sidechaincompress=threshold=0.02:ratio=10:attack=20:release=450[ducked]',
    `[ducked][voice]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.84:level=false,aresample=${SAMPLE_RATE}[out]`,
  ].join(';');
  await ffmpeg(
    [...inputs, '-filter_complex', filter, '-map', '0:v', '-map', '[out]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k',
      '-t', String(seconds), '-movflags', '+faststart'],
    outFile,
    'add the voice',
  );
}
