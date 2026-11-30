// Runs the real command in a temporary copy of the project, against a local stand-in for the APIs.
import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { SCRIPT, STORYBOARD } from '../video-engine/fixtures/full-video.ts';

const ROOT = path.join(import.meta.dirname, '..');
const project = fs.mkdtempSync(path.join(os.tmpdir(), 'animation-cli-'));
const at = (...parts: string[]) => path.join(project, ...parts);
let server: http.Server;
let requests: string[] = [];
let failSpeech = false;

function chatReply(system: string): string {
  if (system.startsWith('# Video narration script')) return JSON.stringify(SCRIPT);
  if (system.startsWith('# Animation storyboard')) return JSON.stringify(STORYBOARD);
  if (system.includes('metadata for a news article')) return '{"title":"Hidden Orders","description":"d"}';
  if (system.includes('teaser versions')) return 'A teaser.';
  return 'The post text.';
}

beforeAll(async () => {
  const tone = at('tone.wav');
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=500:duration=0.6', tone]);
  for (const name of ['post-with-animation.js', 'post-common.js', 'env.js', 'http.js', 'skills.js', 'package.json', 'video-engine', 'config', 'skills', 'assets']) {
    fs.cpSync(path.join(ROOT, name), at(name), { recursive: true });
  }
  fs.symlinkSync(path.join(ROOT, 'node_modules'), at('node_modules'));
  server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      requests.push(req.url!);
      if (req.url === '/a.wav') return res.end(fs.readFileSync(tone));
      if (req.url === '/speech' && failSpeech) return res.writeHead(500).end('speech is down');
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      res.setHeader('Content-Type', 'application/json');
      if (req.url === '/speech') return res.end(JSON.stringify({ output: { audio: { url: `${base}/a.wav` } } }));
      res.end(JSON.stringify({ choices: [{ message: { content: chatReply(JSON.parse(body).messages[0].content) } }] }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
});
afterAll(() => { server.close(); fs.rmSync(project, { recursive: true, force: true }); });

function writeEnv(omit?: string) {
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const env: Record<string, string> = {
    ALIBABA_API_KEY: 'k', ALIBABA_API_BASE_URL: base, ALIBABA_COMPATIBLE_BASE_URL: base, ALIBABA_CHAT_COMPLETIONS_PATH: '/chat',
    ALIBABA_CHAT_MODEL: 'm', ALIBABA_AUDIO_MODEL: 't', ALIBABA_AUDIO_GENERATION_PATH: '/speech', ALIBABA_AUDIO_VOICE: 'v',
    VIDEO_WIDTH: '270', VIDEO_HEIGHT: '480', VIDEO_FPS: '10',
  };
  if (omit) delete env[omit];
  fs.writeFileSync(at('.env'), Object.entries(env).map(([k, v]) => `${k}=${v}`).join('\n'));
}

beforeEach(() => {
  requests = [];
  failSpeech = false;
  writeEnv();
  fs.rmSync(at('prompts-animation'), { recursive: true, force: true });
});

const run = (...args: string[]) => new Promise<{ code: number; output: string }>((resolve) => {
  execFile('node', ['post-with-animation.js', ...args], { cwd: project, timeout: 120000 }, (err, stdout, stderr) => {
    resolve({ code: err ? Number(err.code ?? 1) : 0, output: stdout + stderr });
  });
});
const queue = (name: string) => {
  fs.mkdirSync(at('prompts-animation', 'pending'), { recursive: true });
  fs.writeFileSync(at('prompts-animation', 'pending', name), 'A video on AI security.');
};
const list = (folder: string) => (fs.existsSync(at('prompts-animation', folder)) ? fs.readdirSync(at('prompts-animation', folder)) : []);

describe('post-with-animation.js', () => {
  it('turns a queued prompt into a post and a video, without touching the video queue', async () => {
    queue('idea.md');
    const result = await run();
    expect(result.output).toContain('Saved video to:');
    expect(result.code).toBe(0);
    expect(list('done')).toEqual(['idea.md']);
    expect(list('pending')).toEqual([]);
    const outputs = fs.readdirSync(at('prompts-animation', 'output', 'idea.md'));
    expect(outputs).toEqual(expect.arrayContaining(['post.md', 'metadata.json', 'post-for-social-networks.md', 'video-script.json', 'storyboard.json', 'narration']));
    expect(outputs.filter((f) => f.endsWith('.mp4'))).toHaveLength(1);
    expect(outputs).not.toContain('video-prompt.txt');
    expect(fs.existsSync(at('prompts-video'))).toBe(false);
  }, 150000);

  it('keeps a failed prompt in progress, and finishes it on the next run', async () => {
    queue('idea.md');
    failSpeech = true;
    const failed = await run();
    expect(failed.code).toBe(1);
    expect(failed.output).toContain('speech is down');
    expect(list('in-progress')).toEqual(['idea.md']);
    failSpeech = false;
    expect((await run()).code).toBe(0);
    expect(list('done')).toEqual(['idea.md']);
  }, 200000);

  it('checks the video settings before spending anything on the post', async () => {
    queue('idea.md');
    writeEnv('ALIBABA_AUDIO_VOICE');
    const result = await run();
    expect(result.code).toBe(1);
    expect(result.output).toContain('ALIBABA_AUDIO_VOICE not found in .env');
    expect(requests).toEqual([]);
    expect(list('pending')).toEqual(['idea.md']);
  }, 60000);

  it('re-renders and rewrites the social post for a finished folder', async () => {
    queue('idea.md');
    await run();
    const folder = at('prompts-animation', 'output', 'idea.md');
    requests = [];
    expect((await run('--render-only', folder)).code).toBe(0);
    expect(requests).toEqual([]);
    expect((await run('--social-post-only', folder)).code).toBe(0);
    expect(requests).toEqual(['/chat']);
  }, 200000);

  it.each(['--render-only', '--social-post-only'])('%s without a folder explains the usage', async (option) => {
    const result = await run(option);
    expect(result.code).toBe(1);
    expect(result.output).toContain(`${option} requires <path-to-post-directory>`);
  });

  it('says when there is nothing to do', async () => {
    expect((await run()).output).toContain('No prompts to process.');
  });
});
