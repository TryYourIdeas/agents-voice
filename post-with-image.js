import fs from 'fs';
import path from 'path';
import { loadEnv } from './env.js';
import { findSkillByRole, findSkillsByCategory } from './skills.js';
import { chatDispatcher } from './http.js';
import { generateImage } from './image.js';
import { uploadFile } from './s3.js';

const PROMPTS_DIR = path.join(import.meta.dirname, 'prompts-post');
const OUTPUT_DIR = path.join(PROMPTS_DIR, 'output');
const PENDING_DIR = path.join(PROMPTS_DIR, 'pending');
const IN_PROGRESS_DIR = path.join(PROMPTS_DIR, 'in-progress');
const DONE_DIR = path.join(PROMPTS_DIR, 'done');
const MAX_TOOL_ITERATIONS = 15;
const MAX_FETCH_CHARS = 24000;
const PUBLISH_BASE_URL = 'https://tryyourideas.com/api';
const SITE_BASE_URL = 'https://www.tryyourideas.com';
const SOCIAL_POST_MAX_WORDS = 500;

const tools = [
  {
    type: 'function',
    function: {
      name: 'fetch_url',
      description:
        'Fetch the contents of a URL over HTTP(S) and return it as plain text (HTML is stripped of tags). ' +
        `Content longer than ${MAX_FETCH_CHARS} characters is truncated (see the "truncated" field). ` +
        'This is expected for long pages: work with the text you get back rather than searching for mirrors, ' +
        'proxies, or alternate sources to retrieve the rest.',
      parameters: {
        type: 'object',
        properties: {
          url: {
            type: 'string',
            description: 'The fully-qualified URL to fetch, e.g. https://example.com',
          },
        },
        required: ['url'],
      },
    },
  },
];

function htmlToText(html) {
  return html
    .replace(/<(script|style|head|noscript)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n\n')
    .trim();
}

async function fetchUrl(url) {
  console.log(`  [fetch_url] GET ${url}`);
  const response = await fetch(url);
  const raw = await response.text();
  const contentType = response.headers.get('content-type') || '';
  const text = contentType.includes('html') ? htmlToText(raw) : raw;

  const truncated = text.length > MAX_FETCH_CHARS;
  console.log(`  [fetch_url] <- status ${response.status}, ${text.length} chars${truncated ? ' (truncated)' : ''}`);
  return JSON.stringify({
    status: response.status,
    truncated,
    content: truncated ? text.slice(0, MAX_FETCH_CHARS) : text,
  });
}

async function callToolFunction(name, argsJson) {
  const args = argsJson ? JSON.parse(argsJson) : {};
  if (name === 'fetch_url') {
    return fetchUrl(args.url);
  }
  throw new Error(`Unknown tool: ${name}`);
}

const CHAT_REQUEST_ATTEMPTS = 3;
const CHAT_RETRY_BASE_DELAY_MS = 2000;

// Retries only network-level failures (fetch throws, e.g. "fetch failed"); HTTP error responses are returned as-is.
async function fetchChatWithRetry(url, options) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fetch(url, { ...options, dispatcher: chatDispatcher });
    } catch (err) {
      const cause = err.cause ? ` (${err.cause.code || err.cause.message})` : '';
      if (attempt >= CHAT_REQUEST_ATTEMPTS) {
        throw new Error(`${err.message}${cause} after ${attempt} attempts`);
      }
      const delayMs = CHAT_RETRY_BASE_DELAY_MS * attempt;
      console.log(`  [chat] network error${cause}, retrying in ${delayMs}ms (attempt ${attempt}/${CHAT_REQUEST_ATTEMPTS})`);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

function getChatConfig() {
  const env = loadEnv(path.join(import.meta.dirname, '.env'));
  const apiKey = env.ALIBABA_API_KEY;
  const baseUrl = env.ALIBABA_COMPATIBLE_BASE_URL;
  const completionsPath = env.ALIBABA_CHAT_COMPLETIONS_PATH;
  const model = env.ALIBABA_CHAT_MODEL;

  if (!apiKey) {
    throw new Error('ALIBABA_API_KEY not found in .env');
  }
  if (!baseUrl) {
    throw new Error('ALIBABA_COMPATIBLE_BASE_URL not found in .env');
  }
  if (!completionsPath) {
    throw new Error('ALIBABA_CHAT_COMPLETIONS_PATH not found in .env');
  }
  if (!model) {
    throw new Error('ALIBABA_CHAT_MODEL not found in .env');
  }

  return { apiKey, baseUrl, completionsPath, model };
}

function getPublishConfig() {
  const env = loadEnv(path.join(import.meta.dirname, '.env'));
  const apiKey = env.PUBLISH_POST_API_KEY;

  if (!apiKey) {
    throw new Error('PUBLISH_POST_API_KEY not found in .env');
  }

  return { apiKey, baseUrl: PUBLISH_BASE_URL, author: env.PUBLISH_POST_AUTHOR };
}

async function callModel(config, systemContent, userContent) {
  const response = await fetchChatWithRetry(`${config.baseUrl}${config.completionsPath}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      messages: [
        { role: 'system', content: systemContent },
        { role: 'user', content: userContent },
      ],
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Chat request failed (${response.status}): ${text}`);
  }

  const result = await response.json();
  const message = result.choices && result.choices[0] && result.choices[0].message;
  if (!message || !message.content) {
    throw new Error(`Unexpected response: ${JSON.stringify(result)}`);
  }

  return message.content;
}

async function callModelWithTools(config, systemContent, userContent) {
  const messages = [
    { role: 'system', content: systemContent },
    { role: 'user', content: userContent },
  ];

  // The last round is tool-free: once the research budget is spent, the model must write the answer
  // from what it has already gathered instead of failing the whole run.
  for (let iteration = 0; iteration <= MAX_TOOL_ITERATIONS; iteration++) {
    const isFinalRound = iteration === MAX_TOOL_ITERATIONS;
    if (isFinalRound) {
      console.log(`  [tool loop] tool budget (${MAX_TOOL_ITERATIONS}) exhausted, requesting final answer without tools`);
      messages.push({
        role: 'user',
        content: 'You have used all available tool calls. Do not request any more tools. Write the complete ' +
          'response now using only the information already gathered.',
      });
    } else {
      console.log(`  [tool loop] iteration ${iteration + 1}/${MAX_TOOL_ITERATIONS}`);
    }

    const response = await fetchChatWithRetry(`${config.baseUrl}${config.completionsPath}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({ model: config.model, messages, tools: isFinalRound ? undefined : tools }),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Chat request failed (${response.status}): ${text}`);
    }

    const result = await response.json();
    const message = result.choices && result.choices[0] && result.choices[0].message;
    if (!message) {
      throw new Error(`Unexpected response: ${JSON.stringify(result)}`);
    }

    if (!message.tool_calls || message.tool_calls.length === 0) {
      if (!message.content) {
        throw new Error(`Empty final answer: ${JSON.stringify(result)}`);
      }
      console.log('  [tool loop] model returned a final answer, no more tool calls');
      return message.content;
    }

    if (isFinalRound) {
      throw new Error(`Model requested tools after the final round: ${JSON.stringify(message.tool_calls)}`);
    }

    messages.push(message);

    for (const toolCall of message.tool_calls) {
      const { name, arguments: argsJson } = toolCall.function;
      console.log(`  [tool loop] model called ${name}(${argsJson})`);
      let toolResult;
      try {
        toolResult = await callToolFunction(name, argsJson);
      } catch (err) {
        console.log(`  [tool loop] ${name} failed: ${err.message}`);
        toolResult = JSON.stringify({ error: err.message });
      }
      messages.push({
        role: 'tool',
        tool_call_id: toolCall.id,
        content: toolResult,
      });
    }
  }

  throw new Error('Tool loop ended without a final answer');
}

function extractFencedBlock(text) {
  const match = text.match(/```[a-zA-Z]*\n([\s\S]*?)```/);
  return match ? match[1].trim() : text.trim();
}

async function improvePrompt(config, rawPrompt) {
  const skill = findSkillByRole('prompt-improver');
  const system =
    `${skill.instructions}\n\n` +
    'You are running in a fully automated, non-interactive pipeline: there is no user available to answer ' +
    'clarifying questions and no research tools are available. Skip the question-asking phases entirely. ' +
    'Instead, resolve any ambiguity yourself with explicit, reasonable assumptions, and respond with ONLY the ' +
    'final, improved, execution-ready prompt describing the post to write. No phase headers, no meta-commentary.';
  return callModel(config, system, rawPrompt);
}

async function writePost(config, improvedPrompt) {
  const system =
    'You are a skilled content writer. Write the complete post described by the brief below. ' +
    'Use the fetch_url tool if the brief references a URL or needs current information from the web. ' +
    'Respond with only the post text, ready to publish.';
  return callModelWithTools(config, system, improvedPrompt);
}

async function humanizePost(config, postText) {
  const skill = findSkillByRole('humanizer');
  const system =
    `${skill.instructions}\n\n` +
    'Invocation mode: Embedded mode. Output only the final rewritten text, nothing else.';
  return callModel(config, system, postText);
}

async function buildIllustrationPrompt(config, skill, sourceText) {
  const reply = await callModel(config, skill.instructions, sourceText);
  return extractFencedBlock(reply);
}

async function selectImagePromptSkills(config, rawPrompt, candidates) {
  const optionsList = candidates
    .map((candidate) => `- role: "${candidate.role}" — ${candidate.name}: ${candidate.description}`)
    .join('\n');
  const system =
    'You choose which image-prompt style(s) fit a content request best. Given the raw request below and the ' +
    'list of available styles, respond with ONLY a JSON array of the chosen "role" string(s) from the list ' +
    '(no markdown fences, no commentary). Pick exactly one role in almost all cases; pick more than one only ' +
    'if the request clearly and explicitly asks for multiple distinct visual treatments (e.g. both a serious ' +
    `cover image and a separate funny/meme image).\n\nAvailable styles:\n${optionsList}`;
  const reply = await callModel(config, system, rawPrompt);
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

async function selectFeaturedImage(config, finalPost, images) {
  if (images.length === 1) {
    return images[0];
  }

  const optionsList = images.map((image) => `- "${image.role}" (from the ${image.skillName} style)`).join('\n');
  const system =
    "Given the article text below and the following image variants generated for it, choose which single one " +
    "should be the featured/cover image, based on which best fits the article's tone and content. Respond " +
    `with ONLY the chosen role string, exactly as written, nothing else.\n\nVariants:\n${optionsList}`;
  const reply = await callModel(config, system, finalPost);
  const choice = reply.trim().replace(/^["']|["']$/g, '');

  return images.find((image) => image.role === choice) || images[0];
}

async function generateIllustratedImages(config, rawPrompt, sourceText, outputDir) {
  console.log('Selecting image prompt style...');
  const candidates = findSkillsByCategory('image-prompt');
  const selectedRoles = await selectImagePromptSkills(config, rawPrompt, candidates);

  const images = [];
  for (const role of selectedRoles) {
    const skill = candidates.find((candidate) => candidate.role === role);

    console.log(`Building image prompt (${skill.name})...`);
    const illustrationPrompt = await buildIllustrationPrompt(config, skill, sourceText);

    const suffix = role === 'image-prompt' ? '' : `-${role.replace(/^image-prompt-/, '')}`;
    const imagePromptPath = path.join(outputDir, `image-prompt${suffix}.txt`);
    fs.writeFileSync(imagePromptPath, `${illustrationPrompt}\n`);

    console.log(`Generating image (${skill.name})...`);
    const imageFiles = await generateImage(illustrationPrompt, outputDir, { filePrefix: `image${suffix}` });

    images.push({ role, skillName: skill.name, imagePromptPath, imageFiles });
  }

  return images;
}

async function buildArticleMetadata(config, finalPost) {
  const system =
    'You write metadata for a news article. Given the article body below, respond with ONLY a JSON object ' +
    '(no markdown fences, no commentary) with exactly these keys: "title" (a concise, compelling headline, ' +
    'under 100 characters, no surrounding quotes) and "description" (a one-sentence summary, under 200 ' +
    'characters). Do not invent facts that are not present in the article.';
  const reply = await callModel(config, system, finalPost);
  const jsonText = extractFencedBlock(reply);

  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch (err) {
    throw new Error(`Failed to parse article metadata JSON: ${err.message}\nRaw reply: ${reply}`);
  }
  if (!parsed.title) {
    throw new Error(`Article metadata missing title: ${JSON.stringify(parsed)}`);
  }

  return {
    title: String(parsed.title).trim(),
    description: parsed.description ? String(parsed.description).trim() : undefined,
  };
}

function limitWords(text, maxWords) {
  const words = text.trim().split(/\s+/);
  if (words.length <= maxWords) {
    return text.trim();
  }
  return words.slice(0, maxWords).join(' ');
}

async function buildSocialPost(config, finalPost, postUrl) {
  const system =
    'You write short teaser versions of news articles for social networks (X/Twitter, LinkedIn, Facebook). ' +
    `Given the full article text below, write a condensed, engaging version in no more than ${SOCIAL_POST_MAX_WORDS} ` +
    'words that captures the key point and hooks the reader. Respond with ONLY the social post text — no ' +
    'headers, no commentary, no markdown fences, no links or calls to action (a link will be appended separately).';
  const reply = await callModel(config, system, finalPost);
  const body = limitWords(extractFencedBlock(reply), SOCIAL_POST_MAX_WORDS);
  return `${body}\n\nSee full post in ${postUrl}`;
}

function writeSocialPostFile(outputDir, socialPost) {
  const socialPostPath = path.join(outputDir, 'post-for-social-networks.md');
  fs.writeFileSync(socialPostPath, `${socialPost.trim()}\n`);
  return socialPostPath;
}

function slugify(title) {
  return title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function buildUniqueSlug(title) {
  const base = slugify(title).replace(/-+$/, '');
  return `${base}-${Date.now()}`;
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
  const config = getChatConfig();

  if (options.imageOnly) {
    const images = await generateIllustratedImages(config, rawPrompt, rawPrompt, outputDir);

    return {
      imagePromptPaths: images.map((image) => image.imagePromptPath),
      imageFiles: images.flatMap((image) => image.imageFiles),
    };
  }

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

  console.log('Building social post...');
  const postUrl = `${SITE_BASE_URL}/news/${slug}`;
  const socialPost = await buildSocialPost(config, finalPost, postUrl);
  const socialPostPath = writeSocialPostFile(outputDir, socialPost);

  const images = await generateIllustratedImages(config, rawPrompt, finalPost, outputDir);
  const imagePromptPaths = images.map((image) => image.imagePromptPath);
  const imageFiles = images.flatMap((image) => image.imageFiles);

  let publishResult;
  if (options.post !== false) {
    console.log('Publishing article...');
    const publishConfig = getPublishConfig();
    const featured = await selectFeaturedImage(config, finalPost, images);
    const imageUrl = await uploadFile(featured.imageFiles[0]);

    const article = {
      title: metadata.title,
      slug,
      bodyHtml: textToHtml(finalPost),
      image: imageUrl,
      status: 'draft',
    };
    if (metadata.description) {
      article.description = metadata.description;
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

function loadPostAndSlug(postDir) {
  const resolvedDir = path.resolve(postDir);

  if (!fs.existsSync(resolvedDir) || !fs.statSync(resolvedDir).isDirectory()) {
    throw new Error(`Post directory not found: ${resolvedDir}`);
  }

  const postPath = path.join(resolvedDir, 'post.md');
  if (!fs.existsSync(postPath)) {
    throw new Error(`No post.md found in ${resolvedDir}`);
  }

  const metadataPath = path.join(resolvedDir, 'metadata.json');
  if (!fs.existsSync(metadataPath)) {
    throw new Error(`No metadata.json found in ${resolvedDir}`);
  }

  let metadata;
  try {
    metadata = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));
  } catch (err) {
    throw new Error(`Could not parse metadata.json in ${resolvedDir}: ${err.message}`);
  }
  if (!metadata.slug) {
    throw new Error(`metadata.json in ${resolvedDir} is missing a "slug" field`);
  }

  const finalPost = fs.readFileSync(postPath, 'utf8').trim();
  return { resolvedDir, finalPost, slug: metadata.slug };
}

async function runSocialPostOnly(postDir) {
  const config = getChatConfig();
  const { resolvedDir, finalPost, slug } = loadPostAndSlug(postDir);
  const postUrl = `${SITE_BASE_URL}/news/${slug}`;

  console.log('Building social post...');
  const socialPost = await buildSocialPost(config, finalPost, postUrl);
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
