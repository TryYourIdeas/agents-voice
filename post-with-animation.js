// Turns each prompt queued in prompts-animation/pending/ into a post and a narrated animation.
import fs from 'fs';
import path from 'path';
import { loadEnv } from './env.js';
import {
  getChatConfig, callModel, improvePrompt, writePost, humanizePost, buildArticleMetadata,
  buildUniqueSlug, buildSocialPost, writeSocialPostFile, loadPostAndSlug,
} from './post-common.js';
import { produceVideo, renderOnly } from './video-engine/produce.ts';
import { readVideoSettings } from './video-engine/settings.ts';

const PROMPTS_DIR = path.join(import.meta.dirname, 'prompts-animation');
const OUTPUT_DIR = path.join(PROMPTS_DIR, 'output');
const PENDING_DIR = path.join(PROMPTS_DIR, 'pending');
const IN_PROGRESS_DIR = path.join(PROMPTS_DIR, 'in-progress');
const DONE_DIR = path.join(PROMPTS_DIR, 'done');
const SITE_BASE_URL = 'https://www.tryyourideas.com';

function getVideoSettings() {
  return readVideoSettings(loadEnv(path.join(import.meta.dirname, '.env')));
}

async function runPostWithAnimationPipeline(rawPrompt, outputDir, settings) {
  const config = getChatConfig();

  console.log('Improving prompt...');
  const improvedPrompt = await improvePrompt(config, rawPrompt);

  console.log('Writing post...');
  const draftPost = await writePost(config, improvedPrompt);

  console.log('Humanizing post...');
  const finalPost = await humanizePost(config, draftPost);

  const postPath = path.join(outputDir, 'post.md');
  fs.writeFileSync(postPath, `${finalPost.trim()}\n`);

  console.log('Building article metadata...');
  const metadata = await buildArticleMetadata(config, finalPost);
  const slug = buildUniqueSlug(metadata.title);

  const metadataPath = path.join(outputDir, 'metadata.json');
  fs.writeFileSync(
    metadataPath,
    `${JSON.stringify({ title: metadata.title, slug, description: metadata.description || null }, null, 2)}\n`
  );

  const video = await produceVideo({
    chat: (system, user) => callModel(config, system, user),
    post: finalPost,
    outputDir,
    settings,
    seed: slug,
  });

  console.log('Building social post...');
  const socialPost = await buildSocialPost(config, finalPost, `${SITE_BASE_URL}/news/${slug}`);
  const socialPostPath = writeSocialPostFile(outputDir, socialPost);

  return { finalPost, postPath, metadataPath, socialPostPath, ...video };
}

function listFiles(dir) {
  return fs
    .readdirSync(dir)
    .filter((name) => fs.statSync(path.join(dir, name)).isFile())
    .sort();
}

async function processPromptFile(filePath, settings) {
  const filename = path.basename(filePath);
  console.log(`\n=== Processing ${filename} ===`);

  const rawPrompt = fs.readFileSync(filePath, 'utf8').trim();
  const outputDir = path.join(OUTPUT_DIR, filename);
  fs.mkdirSync(outputDir, { recursive: true });

  const result = await runPostWithAnimationPipeline(rawPrompt, outputDir, settings);

  console.log('\n--- Post ---\n');
  console.log(result.finalPost);
  console.log(`\nSaved post to: ${result.postPath}`);
  console.log(`Saved metadata to: ${result.metadataPath}`);
  console.log(`Saved video script to: ${result.scriptPath}`);
  console.log(`Saved storyboard to: ${result.storyboardPath}`);
  console.log(`Saved social post to: ${result.socialPostPath}`);
  console.log(`Saved video to: ${result.videoPath}`);

  const donePath = path.join(DONE_DIR, filename);
  fs.renameSync(filePath, donePath);
  console.log(`Moved prompt to: ${donePath}`);
}

async function runSocialPostOnly(postDir) {
  const config = getChatConfig();
  const { resolvedDir, finalPost, slug } = loadPostAndSlug(postDir);

  console.log('Building social post...');
  const socialPost = await buildSocialPost(config, finalPost, `${SITE_BASE_URL}/news/${slug}`);
  const socialPostPath = writeSocialPostFile(resolvedDir, socialPost);

  console.log('\n--- Social post ---\n');
  console.log(socialPost);
  console.log(`\nSaved social post to: ${socialPostPath}`);
}

/** The folder given after an option, or undefined when the option is absent. */
function folderFor(args, option) {
  const index = args.indexOf(option);
  if (index === -1) return undefined;
  if (!args[index + 1]) {
    throw new Error(`${option} requires <path-to-post-directory>`);
  }
  return args[index + 1];
}

async function main() {
  const args = process.argv.slice(2);

  const socialPostDir = folderFor(args, '--social-post-only');
  if (socialPostDir) {
    await runSocialPostOnly(socialPostDir);
    return;
  }

  const renderDir = folderFor(args, '--render-only');
  if (renderDir) {
    console.log(`Saved video to: ${await renderOnly(renderDir, getVideoSettings())}`);
    return;
  }

  fs.mkdirSync(PENDING_DIR, { recursive: true });
  fs.mkdirSync(IN_PROGRESS_DIR, { recursive: true });
  fs.mkdirSync(DONE_DIR, { recursive: true });

  const leftoverInProgress = listFiles(IN_PROGRESS_DIR);
  const pendingFiles = listFiles(PENDING_DIR);
  if (leftoverInProgress.length === 0 && pendingFiles.length === 0) {
    console.log('No prompts to process.');
    return;
  }

  // Checked before any prompt is touched, so a missing setting costs nothing.
  const settings = getVideoSettings();

  for (const filename of leftoverInProgress) {
    await processPromptFile(path.join(IN_PROGRESS_DIR, filename), settings);
  }

  for (const filename of pendingFiles) {
    const inProgressPath = path.join(IN_PROGRESS_DIR, filename);
    fs.renameSync(path.join(PENDING_DIR, filename), inProgressPath);
    await processPromptFile(inProgressPath, settings);
  }
}

main().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
