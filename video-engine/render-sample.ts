// Renders a short sample with real narration, to judge the look and sound without writing a post.
// Usage: node video-engine/render-sample.ts <output-dir>
import fs from 'node:fs';
import path from 'node:path';
import { loadEnv } from '../env.js';
import { loadVideoConfig } from './config.ts';
import { SAMPLE_BEATS, sampleTimeline } from './fixtures/sample.ts';
import { addMusicAndSound, addVoice } from './mix.ts';
import { renderVideo } from './render.ts';
import { readVideoSettings } from './settings.ts';
import { synthesizeNarration } from './voice.ts';

async function main() {
  const [target] = process.argv.slice(2);
  if (!target) throw new Error('Usage: node video-engine/render-sample.ts <output-dir>');
  const root = path.join(import.meta.dirname, '..');
  // Shell variables override .env here, so settings can be tried before they are saved.
  const settings = readVideoSettings({ ...loadEnv(path.join(root, '.env')), ...(process.env as Record<string, string>) });
  const config = loadVideoConfig();
  const outputDir = path.resolve(target);
  fs.mkdirSync(outputDir, { recursive: true });

  const script = {
    title: 'Sample',
    beats: SAMPLE_BEATS.map((b) => ({ id: b.storyboard.beatId, role: b.role, narration: b.narration, visualIntent: '' })),
  };
  console.log('Generating narration...');
  const narrated = await synthesizeNarration(settings, script, outputDir);
  const timeline = sampleTimeline(config, settings, narrated);

  console.log(`Rendering ${timeline.frameCount} frames (${(timeline.totalMs / 1000).toFixed(1)}s)...`);
  const started = Date.now();
  const silent = path.join(outputDir, 'silent.mp4');
  await renderVideo(timeline, config, silent);
  const renderSeconds = (Date.now() - started) / 1000;
  console.log(`Rendered in ${renderSeconds.toFixed(1)}s (${(renderSeconds / (timeline.totalMs / 1000)).toFixed(1)}s per second of video)`);

  console.log('Adding music and sound...');
  const bed = await addMusicAndSound(timeline, path.join(root, 'assets', 'music'), 'sample', outputDir);
  console.log('Adding voice...');
  const video = path.join(outputDir, 'sample.mp4');
  await addVoice(silent, bed, timeline, narrated, video);
  fs.rmSync(silent);
  fs.rmSync(bed);
  console.log(`Saved ${video}`);
}

main().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
