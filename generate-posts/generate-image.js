import path from 'path';
import { generateImage } from './image.js';

async function main() {
  const prompt = process.argv.slice(2).join(' ') || 'generate the image of a boat';
  const outputDir = path.join(import.meta.dirname, 'output');

  console.log(`Generating image for prompt: "${prompt}"`);
  const files = await generateImage(prompt, outputDir);
  console.log('Saved:');
  for (const file of files) {
    console.log(`  ${file}`);
  }
}

main().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
