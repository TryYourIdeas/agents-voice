import path from 'path';
import { generateVideo } from './video.js';

async function main() {
  const args = process.argv.slice(2);
  const lastArg = args[args.length - 1];
  const explicitDuration = args.length > 1 && /^\d+$/.test(lastArg) ? Number(lastArg) : undefined;
  const promptArgs = explicitDuration !== undefined ? args.slice(0, -1) : args;

  const prompt = promptArgs.join(' ') || 'a small boat sailing across a calm ocean at sunset';
  const outputDir = path.join(import.meta.dirname, 'output');

  console.log(`Generating video for prompt: "${prompt}" (duration: ${explicitDuration || 5}s)`);
  const files = await generateVideo(prompt, outputDir, { duration: explicitDuration });
  console.log('Saved:');
  for (const file of files) {
    console.log(`  ${file}`);
  }
}

main().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
