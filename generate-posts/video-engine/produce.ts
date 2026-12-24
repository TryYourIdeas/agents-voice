// The video steps in order: script, narration, storyboard, animation, sound, voice.
import fs from 'node:fs';
import path from 'node:path';
import { loadVideoConfig } from './config.ts';
import { debugLog } from './log.ts';
import { addMusicAndSound, addVoice } from './mix.ts';
import { renderVideo } from './render.ts';
import { generateScript, validateScript } from './script.ts';
import type { VideoSettings } from './settings.ts';
import { generateStoryboard, validateStoryboard } from './storyboard.ts';
import { buildTimeline } from './timeline.ts';
import type { ChatFn, NarratedBeat, SignOff, Storyboard, Validation, VideoConfig } from './types.ts';
import { SIGN_OFF_FILE, probeDurationMs, synthesizeNarration, synthesizeSignOff } from './voice.ts';

const MUSIC_DIR = path.join(import.meta.dirname, '..', 'assets', 'music');
const SCRIPT_FILE = 'video-script.json';
const STORYBOARD_FILE = 'storyboard.json';
const TARGET_SECONDS = { min: 25, max: 75 };

const writeJson = (file: string, value: unknown) => fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);

function warnAboutLength(beats: NarratedBeat[]): void {
  const seconds = beats.reduce((sum, beat) => sum + beat.audioMs, 0) / 1000;
  if (seconds < TARGET_SECONDS.min || seconds > TARGET_SECONDS.max) {
    console.log(`  Warning: the narration lasts ${Math.round(seconds)}s; the target is ${TARGET_SECONDS.min} to ${TARGET_SECONDS.max}s`);
  }
}

async function assemble(
  beats: NarratedBeat[], storyboard: Storyboard, voice: { audioFile: string; audioMs: number },
  outputDir: string, settings: VideoSettings, config: VideoConfig, seed: string,
): Promise<string> {
  const { caption, moveMs, holdMs } = config.brand.outro;
  const signOff: SignOff = { ...voice, caption, moveMs, holdMs };
  const timeline = buildTimeline(beats, storyboard, settings, config.style, signOff);
  const silent = path.join(outputDir, 'silent.mp4');
  const bed = path.join(outputDir, 'bed.wav');
  try {
    console.log('Rendering animation...');
    debugLog(settings.debug, 'render', `${timeline.frameCount} frames, ${timeline.width}x${timeline.height} at ${timeline.fps} fps`);
    let started = Date.now();
    await renderVideo(timeline, config, silent, (done, total) => {
      if (done % (timeline.fps * 10) === 0 || done === total) console.log(`  [render] ${done}/${total} frames`);
    });
    debugLog(settings.debug, 'render', `rendered in ${Date.now() - started}ms`);

    console.log('Adding music and sound...');
    await addMusicAndSound(timeline, MUSIC_DIR, seed, outputDir);

    console.log('Adding voice...');
    started = Date.now();
    const video = path.join(outputDir, `video-${Date.now()}.mp4`);
    await addVoice(silent, bed, timeline, beats, video);
    debugLog(settings.debug, 'mix', `voice added in ${Date.now() - started}ms: ${video}`);
    return video;
  } finally {
    fs.rmSync(silent, { force: true });
    fs.rmSync(bed, { force: true });
  }
}

export async function produceVideo(opts: {
  chat: ChatFn; post: string; outputDir: string; settings: VideoSettings; seed: string; fetchImpl?: typeof fetch;
}): Promise<{ scriptPath: string; storyboardPath: string; videoPath: string }> {
  const { chat, post, outputDir, settings, seed } = opts;
  const config = loadVideoConfig();
  fs.mkdirSync(outputDir, { recursive: true });

  console.log('Writing video script...');
  debugLog(settings.debug, 'script', `post of ${post.length} characters`);
  const script = await generateScript(chat, post, config);
  const scriptPath = path.join(outputDir, SCRIPT_FILE);
  writeJson(scriptPath, script);

  console.log('Generating narration...');
  const beats = await synthesizeNarration(settings, script, outputDir, opts.fetchImpl);
  warnAboutLength(beats);
  const signOff = await synthesizeSignOff(settings, config.brand.outro.spoken, outputDir, opts.fetchImpl);

  console.log('Building storyboard...');
  debugLog(settings.debug, 'storyboard', `beats: ${beats.map((b) => `${b.id}=${b.audioMs}ms`).join(', ')}`);
  const storyboard = await generateStoryboard(chat, beats, config);
  const storyboardPath = path.join(outputDir, STORYBOARD_FILE);
  writeJson(storyboardPath, storyboard);
  debugLog(settings.debug, 'storyboard', storyboard.beats.map((b) => `${b.beatId}:${b.scene.type}/${b.camera.move}`).join(', '));

  const videoPath = await assemble(beats, storyboard, signOff, outputDir, settings, config, seed);
  return { scriptPath, storyboardPath, videoPath };
}

function readDocument<T>(dir: string, name: string, validate: (value: unknown) => Validation<T>): T {
  const file = path.join(dir, name);
  if (!fs.existsSync(file)) throw new Error(`No ${name} found in ${dir}`);
  let value: unknown;
  try {
    value = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    throw new Error(`Could not parse ${name} in ${dir}: ${(err as Error).message}`);
  }
  const result = validate(value);
  if (result.value === undefined) throw new Error(`${name} is not valid: ${result.errors.join('; ')}`);
  return result.value;
}

/** The music choice follows the post's slug, so a re-render sounds the same. */
function seedFor(outputDir: string): string {
  try {
    return String(JSON.parse(fs.readFileSync(path.join(outputDir, 'metadata.json'), 'utf8')).slug);
  } catch {
    return path.basename(outputDir);
  }
}

/**
 * Builds the video again from a saved script, narration and storyboard, without any model or speech calls.
 * The one exception: a run saved before videos had a closing line gets it spoken once.
 */
export async function renderOnly(outputDir: string, settings: VideoSettings, fetchImpl?: typeof fetch): Promise<string> {
  const config = loadVideoConfig();
  const dir = path.resolve(outputDir);
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) throw new Error(`Post directory not found: ${dir}`);
  const script = readDocument(dir, SCRIPT_FILE, (v) => validateScript(v, config.narrative));
  const beats: NarratedBeat[] = [];
  for (const beat of script.beats) {
    const name = `narration/${beat.id}.wav`;
    const audioFile = path.join(dir, name);
    if (!fs.existsSync(audioFile)) throw new Error(`No ${name} found in ${dir}`);
    beats.push({ ...beat, audioFile, audioMs: await probeDurationMs(audioFile) });
  }
  const storyboard = readDocument(dir, STORYBOARD_FILE, (v) => validateStoryboard(v, beats, config));
  const saved = path.join(dir, SIGN_OFF_FILE);
  let signOff: { audioFile: string; audioMs: number };
  if (fs.existsSync(saved)) signOff = { audioFile: saved, audioMs: await probeDurationMs(saved) };
  else {
    console.log('Speaking the sign-off, which this run was saved without...');
    signOff = await synthesizeSignOff(settings, config.brand.outro.spoken, dir, fetchImpl);
  }
  return assemble(beats, storyboard, signOff, dir, settings, config, seedFor(dir));
}
