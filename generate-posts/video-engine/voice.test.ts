import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { VideoSettings } from './settings.ts';
import { probeDurationMs, synthesizeNarration, synthesizeSpeech } from './voice.ts';

const SETTINGS: VideoSettings = {
  apiKey: 'secret', apiBaseUrl: 'https://api.test', audioModel: 'tts-model', audioPath: '/speech',
  audioVoice: 'voice-a', width: 1080, height: 1920, fps: 30, debug: false,
};

function toneWav(seconds: number): Buffer {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'voice-')), 'tone.wav');
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `sine=frequency=440:duration=${seconds}`, file]);
  return fs.readFileSync(file);
}
const WAV = toneWav(1.5);

interface Call { url: string; init: RequestInit | undefined }
function stubFetch(reply: (call: Call, index: number) => Response) {
  const calls: Call[] = [];
  const impl = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return reply(calls[calls.length - 1], calls.length - 1);
  }) as typeof fetch;
  return { calls, impl };
}
const apiReply = () => Response.json({ output: { audio: { url: 'https://files.test/a.wav' } } });
const happy = (call: Call) => (call.url.startsWith('https://api.test') ? apiReply() : new Response(new Uint8Array(WAV)));

describe('synthesizeSpeech', () => {
  it('requests speech, then downloads it without the API key', async () => {
    const { calls, impl } = stubFetch(happy);
    const audio = await synthesizeSpeech(SETTINGS, 'Hello', impl);
    expect(audio.equals(WAV)).toBe(true);
    expect(calls[0].url).toBe('https://api.test/speech');
    expect(calls[0].init?.method).toBe('POST');
    expect(new Headers(calls[0].init?.headers).get('authorization')).toBe('Bearer secret');
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({
      model: 'tts-model', input: { text: 'Hello', voice: 'voice-a', format: 'wav', sample_rate: 24000 },
    });
    expect(calls[1].url).toBe('https://files.test/a.wav');
    expect(new Headers(calls[1].init?.headers).get('authorization')).toBeNull();
  });

  it('reports an HTTP error with status and body, without retrying', async () => {
    const { calls, impl } = stubFetch(() => new Response('bad voice', { status: 400 }));
    await expect(synthesizeSpeech(SETTINGS, 'Hello', impl)).rejects.toThrow(/400.*bad voice/s);
    expect(calls).toHaveLength(1);
  });

  it('rejects a 200 reply without an audio URL', async () => {
    const { impl } = stubFetch(() => Response.json({ output: { audio: { url: '' } } }));
    await expect(synthesizeSpeech(SETTINGS, 'Hello', impl)).rejects.toThrow(/no audio URL/i);
  });

  it('rejects a failed download', async () => {
    const { impl } = stubFetch((call, i) => (i === 0 ? apiReply() : new Response('expired', { status: 403 })));
    await expect(synthesizeSpeech(SETTINGS, 'Hello', impl)).rejects.toThrow(/download.*403/i);
  });

  it('rejects a download that is not WAV audio', async () => {
    const { impl } = stubFetch((call, i) => (i === 0 ? apiReply() : new Response('<html>oops</html>')));
    await expect(synthesizeSpeech(SETTINGS, 'Hello', impl)).rejects.toThrow(/not WAV/i);
  });

  it('retries network errors, three attempts in total', async () => {
    const { calls, impl } = stubFetch(() => { throw new TypeError('fetch failed'); });
    await expect(synthesizeSpeech(SETTINGS, 'Hello', impl)).rejects.toThrow(/fetch failed.*3 attempts/s);
    expect(calls).toHaveLength(3);
  }, 15000);
});

describe('probeDurationMs', () => {
  it('measures a WAV file and rejects a non-audio file', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'probe-'));
    fs.writeFileSync(path.join(dir, 'a.wav'), WAV);
    fs.writeFileSync(path.join(dir, 'b.wav'), 'nope');
    expect(Math.abs((await probeDurationMs(path.join(dir, 'a.wav'))) - 1500)).toBeLessThan(20);
    await expect(probeDurationMs(path.join(dir, 'b.wav'))).rejects.toThrow();
  });
});

describe('synthesizeNarration', () => {
  const script = { title: 't', beats: [
    { id: 'hook', role: 'hook', narration: 'One', visualIntent: 'a' },
    { id: 'payoff', role: 'payoff', narration: 'Two', visualIntent: 'b' },
  ] };

  it('writes one file per beat and removes stale ones', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'narr-'));
    fs.mkdirSync(path.join(dir, 'narration'));
    fs.writeFileSync(path.join(dir, 'narration', 'old.wav'), 'x');
    const beats = await synthesizeNarration(SETTINGS, script, dir, stubFetch(happy).impl);
    expect(fs.readdirSync(path.join(dir, 'narration')).sort()).toEqual(['hook.wav', 'payoff.wav']);
    expect(beats[0]).toMatchObject({ ...script.beats[0], audioFile: path.join(dir, 'narration', 'hook.wav') });
    expect(beats[1].audioMs).toBeGreaterThan(1400);
  });

  it('names the beat that failed', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'narr-'));
    const { impl } = stubFetch(() => new Response('no', { status: 500 }));
    await expect(synthesizeNarration(SETTINGS, script, dir, impl)).rejects.toThrow(/beat "hook".*500/s);
  });
});
