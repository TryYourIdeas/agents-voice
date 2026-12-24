import fs from 'fs';
import path from 'path';
import { loadEnv } from './env.js';
import { findSkillByRole, findSkillsByCategory } from './skills.js';
import { generateImage } from './image.js';
import { uploadFile } from './s3.js';
import { createChats } from './generation/llm.ts';
import { writeArticle } from './generation/article.ts';
import { articleUrl, loadPostAndSlug, writeSocialPost, writeSocialPostFile } from './generation/social-post.ts';
import { extractFencedBlock } from './generation/writing.ts';

const PROMPTS_DIR = path.join(import.meta.dirname, 'prompts-post');
const OUTPUT_DIR = path.join(PROMPTS_DIR, 'output');
const PENDING_DIR = path.join(PROMPTS_DIR, 'pending');
const IN_PROGRESS_DIR = path.join(PROMPTS_DIR, 'in-progress');
const DONE_DIR = path.join(PROMPTS_DIR, 'done');
const PUBLISH_BASE_URL = 'https://tryyourideas.com/api';


function getPublishConfig() {
  const env = loadEnv(path.join(import.meta.dirname, '.env'));
  const apiKey = env.PUBLISH_POST_API_KEY;

  if (!apiKey) {
    throw new Error('PUBLISH_POST_API_KEY not found in .env');
  }

  return { apiKey, baseUrl: PUBLISH_BASE_URL, author: env.PUBLISH_POST_AUTHOR };
}

async function buildIllustrationPrompt(chat, skill, sourceText) {
  const reply = await chat(skill.instructions, sourceText);
  return extractFencedBlock(reply);
}

async function selectImagePromptSkills(chat, rawPrompt, candidates) {
  const optionsList = candidates
    .map((candidate) => `- role: "${candidate.role}" — ${candidate.name}: ${candidate.description}`)
    .join('\n');
  const system =
    'You choose which image-prompt style(s) fit a content request best. Given the raw request below and the ' +
    'list of available styles, respond with ONLY a JSON array of the chosen "role" string(s) from the list ' +
    '(no markdown fences, no commentary). Pick exactly one role in almost all cases; pick more than one only ' +
    'if the request clearly and explicitly asks for multiple distinct visual treatments (e.g. both a serious ' +
    `cover image and a separate funny/meme image).\n\nAvailable styles:\n${optionsList}`;
  const reply = await chat(system, rawPrompt);
  const jsonText = extractFencedBlock(reply);

  // A bad or empty selection must not abort a run whose post is already written: fall back to the standard style.
  const fallbackRole = (candidates.find((candidate) => candidate.role === 'image-prompt') || candidates[0]).role;

  let roles;
  try {
    roles = JSON.parse(jsonText);
  } catch (err) {
    console.log(`  [image-prompt] could not parse style selection (${err.message}); raw reply: ${reply.trim()}`);
    return [fallbackRole];
  }

  const validRoles = new Set(candidates.map((candidate) => candidate.role));
  const selected = Array.isArray(roles) ? [...new Set(roles.filter((role) => validRoles.has(role)))] : [];
  if (selected.length === 0) {
    console.log(`  [image-prompt] no valid style selected (reply: ${reply.trim()}); falling back to ${fallbackRole}`);
    return [fallbackRole];
  }

  return selected;
}

async function selectFeaturedImage(chat, finalPost, images) {
  if (images.length === 1) {
    return images[0];
  }

  const optionsList = images.map((image) => `- "${image.role}" (from the ${image.skillName} style)`).join('\n');
  const system =
    "Given the article text below and the following image variants generated for it, choose which single one " +
    "should be the featured/cover image, based on which best fits the article's tone and content. Respond " +
    `with ONLY the chosen role string, exactly as written, nothing else.\n\nVariants:\n${optionsList}`;
  const reply = await chat(system, finalPost);
  const choice = reply.trim().replace(/^["']|["']$/g, '');

  return images.find((image) => image.role === choice) || images[0];
}

async function generateIllustratedImages(chat, rawPrompt, sourceText, outputDir) {
  console.log('Selecting image prompt style...');
  const candidates = findSkillsByCategory('image-prompt');
  const selectedRoles = await selectImagePromptSkills(chat, rawPrompt, candidates);

  const images = [];
  for (const role of selectedRoles) {
    const skill = candidates.find((candidate) => candidate.role === role);

    console.log(`Building image prompt (${skill.name})...`);
    const illustrationPrompt = await buildIllustrationPrompt(chat, skill, sourceText);

    const suffix = role === 'image-prompt' ? '' : `-${role.replace(/^image-prompt-/, '')}`;
    const imagePromptPath = path.join(outputDir, `image-prompt${suffix}.txt`);
    fs.writeFileSync(imagePromptPath, `${illustrationPrompt}\n`);

    console.log(`Generating image (${skill.name})...`);
    const imageFiles = await generateImage(illustrationPrompt, outputDir, { filePrefix: `image${suffix}` });

    images.push({ role, skillName: skill.name, imagePromptPath, imageFiles });
  }

  return images;
}

function textToHtml(text) {
  return text
    .trim()
    .split(/\n\s*\n/)
    .map((paragraph) => {
      const escaped = paragraph
        .trim()
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\n/g, '<br>');
      return `<p>${escaped}</p>`;
    })
    .join('\n');
}

async function publishArticle(publishConfig, article) {
  const response = await fetch(`${publishConfig.baseUrl}/admin/news`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${publishConfig.apiKey}`,
    },
    body: JSON.stringify(article),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Publish request failed (${response.status}): ${text}`);
  }

  return response.json();
}

async function runPostPipeline(rawPrompt, outputDir, options = {}) {
  const chats = createChats(loadEnv(path.join(import.meta.dirname, '.env')), 15);

  if (options.imageOnly) {
    const images = await generateIllustratedImages(chats.plain, rawPrompt, rawPrompt, outputDir);

    return {
      imagePromptPaths: images.map((image) => image.imagePromptPath),
      imageFiles: images.flatMap((image) => image.imageFiles),
    };
  }

  const postPath = path.join(outputDir, 'post.md');
  const article = await writeArticle(chats, rawPrompt, (text) => fs.writeFileSync(postPath, `${text.trim()}\n`));
  const { text: finalPost, slug } = article;

  const metadataPath = path.join(outputDir, 'metadata.json');
  fs.writeFileSync(
    metadataPath,
    `${JSON.stringify({ title: article.title, slug, description: article.description || null }, null, 2)}\n`
  );

  console.log('Building social post...');
  const postUrl = articleUrl(slug);
  const socialPost = await writeSocialPost(chats.plain, finalPost, postUrl);
  const socialPostPath = writeSocialPostFile(outputDir, socialPost);

  const images = await generateIllustratedImages(chats.plain, rawPrompt, finalPost, outputDir);
  const imagePromptPaths = images.map((image) => image.imagePromptPath);
  const imageFiles = images.flatMap((image) => image.imageFiles);

  let publishResult;
  if (options.post !== false) {
    console.log('Publishing article...');
    const publishConfig = getPublishConfig();
    const featured = await selectFeaturedImage(chats.plain, finalPost, images);
    const imageUrl = await uploadFile(featured.imageFiles[0]);

    const article = {
      title: article.title,
      slug,
      bodyHtml: textToHtml(finalPost),
      image: imageUrl,
      status: 'draft',
    };
    if (article.description) {
      article.description = article.description;
    }
    if (publishConfig.author) {
      article.author = publishConfig.author;
    }

    publishResult = await publishArticle(publishConfig, article);
    console.log(`Published article (draft): ${publishResult.article && publishResult.article.slug}`);
  }

  return { finalPost, postPath, metadataPath, socialPostPath, imagePromptPaths, imageFiles, publishResult };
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

  const { finalPost, postPath, metadataPath, socialPostPath, imagePromptPaths, imageFiles } = await runPostPipeline(
    rawPrompt,
    outputDir,
    options
  );

  if (finalPost) {
    console.log('\n--- Post ---\n');
    console.log(finalPost);
    console.log(`\nSaved post to: ${postPath}`);
    console.log(`Saved metadata to: ${metadataPath}`);
    console.log(`Saved social post to: ${socialPostPath}`);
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

async function runSocialPostOnly(postDir) {
  const chats = createChats(loadEnv(path.join(import.meta.dirname, '.env')), 15);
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
