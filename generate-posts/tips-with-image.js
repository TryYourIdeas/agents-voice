import fs from 'fs';
import path from 'path';
import { loadEnv } from './env.js';
import { findSkillByRole, findSkillsByCategory } from './skills.js';
import { generateImage } from './image.js';
import { createChats } from './generation/llm.ts';
import { writeTip } from './generation/tip.ts';
import { extractFencedBlock } from './generation/writing.ts';

const PROMPTS_DIR = path.join(import.meta.dirname, 'prompts-tip');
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

  return { apiKey, baseUrl: PUBLISH_BASE_URL };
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

  let roles;
  try {
    roles = JSON.parse(jsonText);
  } catch (err) {
    throw new Error(`Failed to parse image-prompt skill selection JSON: ${err.message}\nRaw reply: ${reply}`);
  }
  if (!Array.isArray(roles) || roles.length === 0) {
    throw new Error(`Image-prompt skill selection did not return a non-empty array: ${JSON.stringify(roles)}`);
  }

  const validRoles = new Set(candidates.map((candidate) => candidate.role));
  const selected = [...new Set(roles.filter((role) => validRoles.has(role)))];
  if (selected.length === 0) {
    throw new Error(`Image-prompt skill selection returned no valid roles: ${JSON.stringify(roles)}`);
  }

  return selected;
}

async function selectFeaturedImage(chat, finalTip, images) {
  if (images.length === 1) {
    return images[0];
  }

  const optionsList = images.map((image) => `- "${image.role}" (from the ${image.skillName} style)`).join('\n');
  const system =
    "Given the tip text below and the following image variants generated for it, choose which single one " +
    "should be the featured image, based on which best fits the tip's tone and content. Respond " +
    `with ONLY the chosen role string, exactly as written, nothing else.\n\nVariants:\n${optionsList}`;
  const reply = await chat(system, finalTip);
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

async function uploadTipImage(publishConfig, filePath) {
  const buffer = fs.readFileSync(filePath);
  const contentType = path.extname(filePath).toLowerCase() === '.png' ? 'image/png' : 'image/jpeg';

  const form = new FormData();
  form.append('file', new Blob([buffer], { type: contentType }), path.basename(filePath));

  const response = await fetch(`${publishConfig.baseUrl}/admin/tips/upload-image`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${publishConfig.apiKey}`,
    },
    body: form,
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Tip image upload failed (${response.status}): ${text}`);
  }

  const result = await response.json();
  if (!result.url) {
    throw new Error(`Tip image upload response missing "url": ${JSON.stringify(result)}`);
  }
  return result.url;
}

async function publishTip(publishConfig, draft) {
  const response = await fetch(`${publishConfig.baseUrl}/admin/tips`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${publishConfig.apiKey}`,
    },
    body: JSON.stringify(tip),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Publish tip request failed (${response.status}): ${text}`);
  }

  return response.json();
}

async function runTipPipeline(rawPrompt, outputDir, options = {}) {
  const chats = createChats(loadEnv(path.join(import.meta.dirname, '.env')));

  if (options.imageOnly) {
    const images = await generateIllustratedImages(chats.plain, rawPrompt, rawPrompt, outputDir);

    return {
      imagePromptPaths: images.map((image) => image.imagePromptPath),
      imageFiles: images.flatMap((image) => image.imageFiles),
    };
  }

  const tipPath = path.join(outputDir, 'tip.md');
  const tip = await writeTip(chats, rawPrompt, (text) => fs.writeFileSync(tipPath, `${text.trim()}\n`));
  const finalTip = tip.text;

  const metadataPath = path.join(outputDir, 'tip-metadata.json');
  fs.writeFileSync(metadataPath, `${JSON.stringify({ title: tip.title }, null, 2)}\n`);

  const images = await generateIllustratedImages(chats.plain, rawPrompt, finalTip, outputDir);
  const imagePromptPaths = images.map((image) => image.imagePromptPath);
  const imageFiles = images.flatMap((image) => image.imageFiles);

  let publishResult;
  if (options.post !== false) {
    console.log('Publishing tip...');
    const publishConfig = getPublishConfig();
    const featured = await selectFeaturedImage(chats.plain, finalTip, images);

    console.log('Uploading tip image...');
    const imageUrl = await uploadTipImage(publishConfig, featured.imageFiles[0]);

    const draft = {
      title: tip.title,
      bodyHtml: textToHtml(finalTip),
      image: imageUrl,
    };

    publishResult = await publishTip(publishConfig, draft);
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
