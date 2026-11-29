import fs from 'fs';
import path from 'path';
import { loadEnv } from './env.js';
import { findSkillByRole, findSkillsByCategory } from './skills.js';
import { chatDispatcher } from './http.js';
import { generateImage } from './image.js';

const PROMPTS_DIR = path.join(import.meta.dirname, 'prompts-tip');
const OUTPUT_DIR = path.join(PROMPTS_DIR, 'output');
const PENDING_DIR = path.join(PROMPTS_DIR, 'pending');
const IN_PROGRESS_DIR = path.join(PROMPTS_DIR, 'in-progress');
const DONE_DIR = path.join(PROMPTS_DIR, 'done');
const MAX_TOOL_ITERATIONS = 5;
const MAX_FETCH_CHARS = 24000;
const PUBLISH_BASE_URL = 'https://tryyourideas.com/api';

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

  return { apiKey, baseUrl: PUBLISH_BASE_URL };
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

  for (let iteration = 0; iteration < MAX_TOOL_ITERATIONS; iteration++) {
    console.log(`  [tool loop] iteration ${iteration + 1}/${MAX_TOOL_ITERATIONS}`);
    const response = await fetchChatWithRetry(`${config.baseUrl}${config.completionsPath}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({ model: config.model, messages, tools }),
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
      console.log('  [tool loop] model returned a final answer, no more tool calls');
      return message.content;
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

  throw new Error(`Exceeded ${MAX_TOOL_ITERATIONS} tool-calling iterations without a final answer`);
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
    'final, improved, execution-ready prompt describing the tip to write. No phase headers, no meta-commentary.';
  return callModel(config, system, rawPrompt);
}

async function writeTip(config, improvedPrompt) {
  const system =
    'You are a skilled writer of short, practical tips for an audience learning to work with AI tools. ' +
    'Write ONE concrete, actionable tip described by the brief below: a few sentences, at most one short ' +
    'paragraph — not a full article. Use the fetch_url tool if the brief references a URL or needs current ' +
    'information from the web. Respond with only the tip text, ready to publish — no title, no headers, ' +
    'no bullet list of multiple tips.';
  return callModelWithTools(config, system, improvedPrompt);
}

async function humanizeTip(config, tipText) {
  const skill = findSkillByRole('humanizer');
  const system =
    `${skill.instructions}\n\n` +
    'Invocation mode: Embedded mode. Output only the final rewritten text, nothing else.';
  return callModel(config, system, tipText);
}

async function buildTipMetadata(config, finalTip) {
  const system =
    'You write a title for a short tip. Given the tip text below, respond with ONLY a JSON object ' +
    '(no markdown fences, no commentary) with exactly this key: "title" (a concise, compelling title, ' +
    'under 100 characters, no surrounding quotes). Do not invent facts that are not present in the tip.';
  const reply = await callModel(config, system, finalTip);
  const jsonText = extractFencedBlock(reply);

  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch (err) {
    throw new Error(`Failed to parse tip metadata JSON: ${err.message}\nRaw reply: ${reply}`);
  }
  if (!parsed.title) {
    throw new Error(`Tip metadata missing title: ${JSON.stringify(parsed)}`);
  }

  return { title: String(parsed.title).trim() };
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

async function selectFeaturedImage(config, finalTip, images) {
  if (images.length === 1) {
    return images[0];
  }

  const optionsList = images.map((image) => `- "${image.role}" (from the ${image.skillName} style)`).join('\n');
  const system =
    "Given the tip text below and the following image variants generated for it, choose which single one " +
    "should be the featured image, based on which best fits the tip's tone and content. Respond " +
    `with ONLY the chosen role string, exactly as written, nothing else.\n\nVariants:\n${optionsList}`;
  const reply = await callModel(config, system, finalTip);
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

async function publishTip(publishConfig, tip) {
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

  console.log('Writing tip...');
  const draftTip = await writeTip(config, improvedPrompt);

  console.log('Humanizing tip...');
  const finalTip = await humanizeTip(config, draftTip);

  const tipPath = path.join(outputDir, 'tip.md');
  fs.writeFileSync(tipPath, `${finalTip.trim()}\n`);

  console.log('Building tip metadata...');
  const metadata = await buildTipMetadata(config, finalTip);

  const metadataPath = path.join(outputDir, 'tip-metadata.json');
  fs.writeFileSync(metadataPath, `${JSON.stringify({ title: metadata.title }, null, 2)}\n`);

  const images = await generateIllustratedImages(config, rawPrompt, finalTip, outputDir);
  const imagePromptPaths = images.map((image) => image.imagePromptPath);
  const imageFiles = images.flatMap((image) => image.imageFiles);

  let publishResult;
  if (options.post !== false) {
    console.log('Publishing tip...');
    const publishConfig = getPublishConfig();
    const featured = await selectFeaturedImage(config, finalTip, images);

    console.log('Uploading tip image...');
    const imageUrl = await uploadTipImage(publishConfig, featured.imageFiles[0]);

    const tip = {
      title: metadata.title,
      bodyHtml: textToHtml(finalTip),
      image: imageUrl,
    };

    publishResult = await publishTip(publishConfig, tip);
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
