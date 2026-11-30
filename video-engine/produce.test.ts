import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SCRIPT, STORYBOARD } from './fixtures/full-video.ts';
import { produceVideo, renderOnly } from './produce.ts';
import type { VideoSettings } from './settings.ts';

const SETTINGS: VideoSettings = {
  apiKey: 'secret-key', apiBaseUrl: 'https://api.test', audioModel: 'tts', audioPath: '/speech', audioVoice: 'v',
  width: 270, height: 480, fps: 10, debug: false,
};
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'produce-'));
const tone = path.join(temp(), 'tone.wav');
execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=500:duration=0.8', tone]);

/** Every text sent to the speech service. */
const spoken: string[] = [];
const speech = (async (url: string | URL | Request, init?: RequestInit) => {
  if (!String(url).endsWith('/speech')) return new Response(new Uint8Array(fs.readFileSync(tone)));
  spoken.push(JSON.parse(String(init!.body)).input.text);
  return Response.json({ output: { audio: { url: 'https://files.test/a.wav' } } });
}) as typeof fetch;
const chat = async (system: string) => JSON.stringify(system.startsWith('# Video narration script') ? SCRIPT : STORYBOARD);

afterEach(() => vi.restoreAllMocks());
const captured = () => {
  const lines: string[] = [];
  vi.spyOn(console, 'log').mockImplementation((line: string) => { lines.push(String(line)); });
  return lines;
};
const videos = (dir: string) => fs.readdirSync(dir).filter((f) => f.endsWith('.mp4'));

describe('produceVideo', () => {
  it('writes the documents, narration and one finished video, reporting each step', async () => {
    const dir = temp();
    const lines = captured();
    const result = await produceVideo({ chat, post: 'The post', outputDir: dir, settings: SETTINGS, seed: 'slug', fetchImpl: speech });
    expect(JSON.parse(fs.readFileSync(result.scriptPath, 'utf8'))).toEqual(SCRIPT);
    expect(JSON.parse(fs.readFileSync(result.storyboardPath, 'utf8'))).toEqual(STORYBOARD);
    expect(fs.readdirSync(path.join(dir, 'narration'))).toHaveLength(8);
    expect(spoken.at(-1)).toBe('Follow Try Your Ideas dot com for more tips on AI.');
    // Seven beats and the sign-off, each with its silences, and the pause on the logo at the end.
    const seconds = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', result.videoPath]).toString());
    expect(seconds).toBeGreaterThan(8 * 1.2 + 0.8);
    expect(videos(dir)).toEqual([path.basename(result.videoPath)]);
    expect(path.basename(result.videoPath)).toMatch(/^video-\d+\.mp4$/);
    expect(fs.readdirSync(dir).sort()).toEqual(['narration', 'storyboard.json', path.basename(result.videoPath), 'video-script.json'].sort());
    const steps = ['Writing video script...', 'Generating narration...', 'Building storyboard...', 'Rendering animation...', 'Adding music and sound...', 'Adding voice...'];
    expect(lines.filter((l) => steps.includes(l))).toEqual(steps);
    expect(lines.join('\n')).toMatch(/Warning: the narration lasts \d+s; the target is 25 to 75s/);
  }, 120000);

  it('logs trace details when asked, without the API key', async () => {
    const lines = captured();
    await produceVideo({ chat, post: 'The post', outputDir: temp(), settings: { ...SETTINGS, debug: true }, seed: 'slug', fetchImpl: speech });
    expect(lines.some((l) => l.includes('[debug:'))).toBe(true);
    expect(lines.join('\n')).not.toContain('secret-key');
  }, 120000);

  it('stops without a video when the storyboard keeps failing', async () => {
    const dir = temp();
    captured();
    const bad = async (system: string) => (system.startsWith('# Video narration script') ? JSON.stringify(SCRIPT) : '{"beats":[]}');
    await expect(produceVideo({ chat: bad, post: 'p', outputDir: dir, settings: SETTINGS, seed: 's', fetchImpl: speech })).rejects.toThrow(/storyboard step failed/);
    expect(videos(dir)).toEqual([]);
  }, 60000);
});

describe('renderOnly', () => {
  async function produced() {
    const dir = temp();
    captured();
    await produceVideo({ chat, post: 'p', outputDir: dir, settings: SETTINGS, seed: 's', fetchImpl: speech });
    return dir;
  }

  it('re-renders from the saved files without calling any API', async () => {
    const dir = await produced();
    const network = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('no network'));
    await new Promise((resolve) => setTimeout(resolve, 2));
    const video = await renderOnly(dir, SETTINGS);
    expect(fs.existsSync(video)).toBe(true);
    expect(videos(dir)).toHaveLength(2);
    expect(network).not.toHaveBeenCalled();
  }, 180000);

  it('speaks only the sign-off for a run saved without one', async () => {
    const dir = await produced();
    fs.rmSync(path.join(dir, 'narration', '_outro.wav'));
    spoken.length = 0;
    await renderOnly(dir, SETTINGS, speech);
    expect(spoken).toEqual(['Follow Try Your Ideas dot com for more tips on AI.']);
    expect(fs.existsSync(path.join(dir, 'narration', '_outro.wav'))).toBe(true);
  }, 180000);

  it('checks the saved documents again', async () => {
    const dir = await produced();
    const board = structuredClone(STORYBOARD);
    board.beats[0].camera.move = 'orbit';
    fs.writeFileSync(path.join(dir, 'storyboard.json'), JSON.stringify(board));
    await expect(renderOnly(dir, SETTINGS)).rejects.toThrow(/storyboard\.json.*orbit/s);
  }, 120000);

  it.each(['video-script.json', 'storyboard.json', 'narration/turn.wav'])('names a missing %s', async (file) => {
    const dir = await produced();
    fs.rmSync(path.join(dir, file));
    await expect(renderOnly(dir, SETTINGS)).rejects.toThrow(new RegExp(file.replace('.', '\\.')));
  }, 120000);
});
