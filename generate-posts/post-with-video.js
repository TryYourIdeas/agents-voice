import fs from 'fs';
import path from 'path';
import { loadEnv } from './env.js';
import { createChats } from './generation/llm.ts';
import { generateClip } from './generation/video.ts';
import { writeArticle } from './generation/article.ts';
import { articleUrl, loadPostAndSlug, writeSocialPost, writeSocialPostFile } from './generation/social-post.ts';

const PROMPTS_DIR = path.join(import.meta.dirname, 'prompts-video');
const OUTPUT_DIR = path.join(PROMPTS_DIR, 'output');
const PENDING_DIR = path.join(PROMPTS_DIR, 'pending');
const IN_PROGRESS_DIR = path.join(PROMPTS_DIR, 'in-progress');
const DONE_DIR = path.join(PROMPTS_DIR, 'done');
const VIDEO_DURATION_SECONDS = 10;

async function runPostWithVideoPipeline(rawPrompt, outputDir) {
  const chats = createChats(loadEnv(path.join(import.meta.dirname, '.env')));

  const postPath = path.join(outputDir, 'post.md');
  const article = await writeArticle(chats, rawPrompt, (text) => fs.writeFileSync(postPath, `${text.trim()}\n`));
  const { text: finalPost, slug } = article;

  const metadataPath = path.join(outputDir, 'metadata.json');
  fs.writeFileSync(
    metadataPath,
    `${JSON.stringify({ title: article.title, slug, description: article.description || null }, null, 2)}\n`
  );

  const { promptPath: videoPromptPath, files: videoFiles } =
    await generateClip(chats.plain, { sourceText: finalPost, outputDir, duration: VIDEO_DURATION_SECONDS });

  console.log('Building social post...');
  const postUrl = articleUrl(slug);
  const socialPost = await writeSocialPost(chats.plain, finalPost, postUrl);
  const socialPostPath = writeSocialPostFile(outputDir, socialPost);

  return { finalPost, postPath, metadataPath, videoPromptPath, videoFiles, socialPostPath };
}

function listFiles(dir) {
  return fs
    .readdirSync(dir)
    .filter((name) => fs.statSync(path.join(dir, name)).isFile())
    .sort();
}

async function processPromptFile(filePath) {
  const filename = path.basename(filePath);
  console.log(`\n=== Processing ${filename} ===`);

  const rawPrompt = fs.readFileSync(filePath, 'utf8').trim();
  const outputDir = path.join(OUTPUT_DIR, filename);
  fs.mkdirSync(outputDir, { recursive: true });

  const { finalPost, postPath, metadataPath, videoPromptPath, videoFiles, socialPostPath } =
    await runPostWithVideoPipeline(rawPrompt, outputDir);

  console.log('\n--- Post ---\n');
  console.log(finalPost);
  console.log(`\nSaved post to: ${postPath}`);
  console.log(`Saved metadata to: ${metadataPath}`);
  console.log(`Saved video prompt to: ${videoPromptPath}`);
  console.log(`Saved social post to: ${socialPostPath}`);
  for (const file of videoFiles) {
    console.log(`Saved video to: ${file}`);
  }

  const donePath = path.join(DONE_DIR, filename);
  fs.renameSync(filePath, donePath);
  console.log(`Moved prompt to: ${donePath}`);
}

async function runSocialPostOnly(postDir) {
  const chats = createChats(loadEnv(path.join(import.meta.dirname, '.env')));
  const { resolvedDir, finalPost, slug } = loadPostAndSlug(postDir);
  const postUrl = articleUrl(slug);

  console.log('Building social post...');
  const socialPost = await writeSocialPost(chats.plain, finalPost, postUrl);
  const socialPostPath = writeSocialPostFile(resolvedDir, socialPost);

  console.log('\n--- Social post ---\n');
  console.log(socialPost);
  console.log(`\nSaved social post to: ${socialPostPath}`);
}

async function main() {
  const args = process.argv.slice(2);

  const socialPostOnlyIndex = args.indexOf('--social-post-only');
  if (socialPostOnlyIndex !== -1) {
    const postDir = args[socialPostOnlyIndex + 1];
    if (!postDir) {
      throw new Error('--social-post-only requires <path-to-post-directory>');
    }
    await runSocialPostOnly(postDir);
    return;
  }

  fs.mkdirSync(PENDING_DIR, { recursive: true });
  fs.mkdirSync(IN_PROGRESS_DIR, { recursive: true });
  fs.mkdirSync(DONE_DIR, { recursive: true });

  const leftoverInProgress = listFiles(IN_PROGRESS_DIR);
  for (const filename of leftoverInProgress) {
    await processPromptFile(path.join(IN_PROGRESS_DIR, filename));
  }

  const pendingFiles = listFiles(PENDING_DIR);
  for (const filename of pendingFiles) {
    const pendingPath = path.join(PENDING_DIR, filename);
    const inProgressPath = path.join(IN_PROGRESS_DIR, filename);
    fs.renameSync(pendingPath, inProgressPath);
    await processPromptFile(inProgressPath);
  }

  if (leftoverInProgress.length === 0 && pendingFiles.length === 0) {
    console.log('No prompts to process.');
  }
}

main().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
