import fs from 'fs';
import path from 'path';
import { loadEnv } from './env.js';
import { createChats } from './generation/llm.ts';
import { generateImages, selectFeaturedImage } from './generation/image.ts';
import { publishTipDraft, readPublishConfig } from './generation/publish.ts';
import { writeTip } from './generation/tip.ts';

const PROMPTS_DIR = path.join(import.meta.dirname, 'prompts-tip');
const OUTPUT_DIR = path.join(PROMPTS_DIR, 'output');
const PENDING_DIR = path.join(PROMPTS_DIR, 'pending');
const IN_PROGRESS_DIR = path.join(PROMPTS_DIR, 'in-progress');
const DONE_DIR = path.join(PROMPTS_DIR, 'done');

async function runTipPipeline(rawPrompt, outputDir, options = {}) {
  const chats = createChats(loadEnv(path.join(import.meta.dirname, '.env')));

  if (options.imageOnly) {
    const images = await generateImages(chats.plain, { request: rawPrompt, sourceText: rawPrompt, outputDir });

    return {
      imagePromptPaths: images.map((image) => image.promptPath),
      imageFiles: images.flatMap((image) => image.files),
    };
  }

  const tipPath = path.join(outputDir, 'tip.md');
  const tip = await writeTip(chats, rawPrompt, (text) => fs.writeFileSync(tipPath, `${text.trim()}\n`));
  const finalTip = tip.text;

  const metadataPath = path.join(outputDir, 'tip-metadata.json');
  fs.writeFileSync(metadataPath, `${JSON.stringify({ title: tip.title }, null, 2)}\n`);

  const images = await generateImages(chats.plain, { request: rawPrompt, sourceText: finalTip, outputDir });
  const imagePromptPaths = images.map((image) => image.promptPath);
  const imageFiles = images.flatMap((image) => image.files);

  let publishResult;
  if (options.post !== false) {
    console.log('Publishing tip...');
    const publishConfig = readPublishConfig(loadEnv(path.join(import.meta.dirname, '.env')));
    const featured = await selectFeaturedImage(chats.plain, finalTip, images, 'tip');
    publishResult = await publishTipDraft(publishConfig, { title: tip.title, text: finalTip, imagePath: featured.files[0] });
    console.log(`Published tip (draft): ${publishResult.tip && publishResult.tip.title}`);
  }

  return { finalTip, tipPath, metadataPath, imagePromptPaths, imageFiles, publishResult };
}

function listFiles(dir) {
  return fs
    .readdirSync(dir)
    .filter((name) => fs.statSync(path.join(dir, name)).isFile())
    .sort();
}

async function processPromptFile(filePath, options = {}) {
  const filename = path.basename(filePath);
  console.log(`\n=== Processing ${filename} ===`);

  const rawPrompt = fs.readFileSync(filePath, 'utf8').trim();
  const outputDir = path.join(OUTPUT_DIR, filename);
  fs.mkdirSync(outputDir, { recursive: true });

  const { finalTip, tipPath, metadataPath, imagePromptPaths, imageFiles } = await runTipPipeline(
    rawPrompt,
    outputDir,
    options
  );

  if (finalTip) {
    console.log('\n--- Tip ---\n');
    console.log(finalTip);
    console.log(`\nSaved tip to: ${tipPath}`);
    console.log(`Saved metadata to: ${metadataPath}`);
  }
  for (const file of imagePromptPaths) {
    console.log(`Saved image prompt to: ${file}`);
  }
  for (const file of imageFiles) {
    console.log(`Saved image to: ${file}`);
  }

  const donePath = path.join(DONE_DIR, filename);
  fs.renameSync(filePath, donePath);
  console.log(`Moved prompt to: ${donePath}`);
}

async function main() {
  const args = process.argv.slice(2);

  const imageOnly = args.includes('--image-only');
  const shouldPost = !imageOnly && !args.includes('--no-post');
  const options = { post: shouldPost, imageOnly };

  fs.mkdirSync(PENDING_DIR, { recursive: true });
  fs.mkdirSync(IN_PROGRESS_DIR, { recursive: true });
  fs.mkdirSync(DONE_DIR, { recursive: true });

  const leftoverInProgress = listFiles(IN_PROGRESS_DIR);
  for (const filename of leftoverInProgress) {
    await processPromptFile(path.join(IN_PROGRESS_DIR, filename), options);
  }

  const pendingFiles = listFiles(PENDING_DIR);
  for (const filename of pendingFiles) {
    const pendingPath = path.join(PENDING_DIR, filename);
    const inProgressPath = path.join(IN_PROGRESS_DIR, filename);
    fs.renameSync(pendingPath, inProgressPath);
    await processPromptFile(inProgressPath, options);
  }

  if (leftoverInProgress.length === 0 && pendingFiles.length === 0) {
    console.log('No prompts to process.');
  }
}

main().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
