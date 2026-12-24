// Synthesises one sentence so a voice can be heard before choosing ALIBABA_AUDIO_VOICE.
// Usage: node video-engine/try-voice.ts <voice> "<sentence>" [out.wav]
import fs from 'node:fs';
import path from 'node:path';
import { loadEnv } from '../env.js';
import { readVideoSettings } from './settings.ts';
import { probeDurationMs, synthesizeSpeech } from './voice.ts';

async function main() {
  const [voice, sentence, out] = process.argv.slice(2);
  if (!voice || !sentence) throw new Error('Usage: node video-engine/try-voice.ts <voice> "<sentence>" [out.wav]');

  const root = path.join(import.meta.dirname, '..');
  // Shell variables override .env here, so settings can be tried before they are saved.
  const env = { ...loadEnv(path.join(root, '.env')), ...(process.env as Record<string, string>), ALIBABA_AUDIO_VOICE: voice };
  const file = path.resolve(out ?? path.join(root, 'output', `voice-${voice}.wav`));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, await synthesizeSpeech(readVideoSettings(env), sentence));
  console.log(`Saved ${file} (${await probeDurationMs(file)} ms)`);
}

main().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
