import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { debugLog } from './log.ts';
import type { VideoSettings } from './settings.ts';
import type { NarratedBeat, VideoScript } from './types.ts';

const REQUEST_TIMEOUT_MS = 120_000;
const ATTEMPTS = 3;
const RETRY_BASE_DELAY_MS = 1000;
const SAMPLE_RATE = 24000;

const run = promisify(execFile);

// Retries only when fetch itself throws; HTTP error responses are returned to the caller.
async function fetchWithRetry(fetchImpl: typeof fetch, url: string, init: RequestInit): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fetchImpl(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    } catch (err) {
      const error = err as Error & { cause?: { code?: string; message?: string } };
      const cause = error.cause ? ` (${error.cause.code ?? error.cause.message})` : '';
      if (attempt >= ATTEMPTS) throw new Error(`${error.message}${cause} after ${attempt} attempts`);
      await new Promise((resolve) => setTimeout(resolve, RETRY_BASE_DELAY_MS * attempt));
    }
  }
}

export async function synthesizeSpeech(s: VideoSettings, text: string, fetchImpl: typeof fetch = fetch): Promise<Buffer> {
  const url = `${s.apiBaseUrl}${s.audioPath}`;
  debugLog(s.debug, 'voice', `POST ${url} model=${s.audioModel} voice=${s.audioVoice} chars=${text.length}`);
  const response = await fetchWithRetry(fetchImpl, url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s.apiKey}` },
    body: JSON.stringify({
      model: s.audioModel,
      input: { text, voice: s.audioVoice, format: 'wav', sample_rate: SAMPLE_RATE },
    }),
  });
  if (!response.ok) {
    throw new Error(`Speech request failed for model "${s.audioModel}", voice "${s.audioVoice}" at ${url} (${response.status}): ${await response.text()}`);
  }

  const result = (await response.json()) as { output?: { audio?: { url?: string } } };
  const audioUrl = result.output?.audio?.url;
  if (!audioUrl) throw new Error(`Speech reply has no audio URL: ${JSON.stringify(result)}`);

  // The audio URL is pre-signed: no Authorization header.
  const download = await fetchWithRetry(fetchImpl, audioUrl, {});
  if (!download.ok) throw new Error(`Speech audio download failed (${download.status})`);
  const audio = Buffer.from(await download.arrayBuffer());
  if (audio.subarray(0, 4).toString('latin1') !== 'RIFF') {
    throw new Error(`Speech audio download is not WAV audio (${audio.length} bytes)`);
  }
  return audio;
}

export async function probeDurationMs(file: string): Promise<number> {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]);
  const seconds = Number(stdout.trim());
  if (!Number.isFinite(seconds) || seconds <= 0) throw new Error(`No audio duration in ${file}`);
  return Math.round(seconds * 1000);
}

export async function synthesizeNarration(
  s: VideoSettings, script: VideoScript, outDir: string, fetchImpl: typeof fetch = fetch,
): Promise<NarratedBeat[]> {
  const dir = path.join(outDir, 'narration');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });

  const beats: NarratedBeat[] = [];
  for (const beat of script.beats) {
    const audioFile = path.join(dir, `${beat.id}.wav`);
    try {
      fs.writeFileSync(audioFile, await synthesizeSpeech(s, beat.narration, fetchImpl));
      const audioMs = await probeDurationMs(audioFile);
      debugLog(s.debug, 'voice', `beat ${beat.id}: ${audioMs}ms`);
      beats.push({ ...beat, audioFile, audioMs });
    } catch (err) {
      throw new Error(`Narration failed for beat "${beat.id}": ${(err as Error).message}`);
    }
  }
  return beats;
}

/** The closing line's file. Beat ids cannot contain "_", so no beat can take this name. */
export const SIGN_OFF_FILE = path.join('narration', '_outro.wav');

export async function synthesizeSignOff(
  s: VideoSettings, text: string, outDir: string, fetchImpl: typeof fetch = fetch,
): Promise<{ audioFile: string; audioMs: number }> {
  const audioFile = path.join(outDir, SIGN_OFF_FILE);
  try {
    fs.mkdirSync(path.dirname(audioFile), { recursive: true });
    fs.writeFileSync(audioFile, await synthesizeSpeech(s, text, fetchImpl));
    return { audioFile, audioMs: await probeDurationMs(audioFile) };
  } catch (err) {
    throw new Error(`Narration failed for the sign-off: ${(err as Error).message}`);
  }
}
