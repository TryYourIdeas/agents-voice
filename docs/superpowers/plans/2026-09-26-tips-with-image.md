# tips-with-image.js Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add `tips-with-image.js`, a queue-driven pipeline that turns a raw prompt into a short tip
plus an illustration, and publishes it as a draft tip via the `home/` project's Tips API.

**Architecture:** A single self-contained script at the project root, structured exactly like the
existing `post-with-image.js` (chat/tool-loop scaffolding, `prompts-tip/{pending,in-progress,done}`
queue, skill-driven image generation), but with a tip-length content pipeline instead of a full
article pipeline, and a new multipart upload + `POST /admin/tips` call instead of the news-publish
call. No shared module is extracted — this project's convention is one self-contained script per
pipeline (`post-with-image.js`, `post-with-video.js` already duplicate this scaffolding).

**Tech Stack:** Node.js (native `fetch`, `FormData`, `Blob` — no new dependencies), existing
`env.js` / `skills.js` / `image.js` helpers.

**Testing note:** This project has no automated test suite (`test.sh` is a manual smoke script).
Every step below is verified with `node --check` (syntax) and, where safe, a `node tips-with-image.js`
dry run against an empty queue (no API keys touched, since `getChatConfig()`/`getPublishConfig()`
are only called once a queued file exists to process). Steps that would spend real API quota
(image generation, actually publishing a tip) are called out explicitly as **manual, user-run**
verification at the end — the plan does not execute those automatically.

---

### Task 1: Scaffolding — imports, constants, fetch_url tool, chat helpers

**Files:**
- Create: `tips-with-image.js`

- [ ] **Step 1: Create the file with imports, constants, and the `fetch_url` tool definition**

```javascript
const fs = require('fs');
const path = require('path');
const { loadEnv } = require('./env');
const { findSkillByRole, findSkillsByCategory } = require('./skills');
const { generateImage } = require('./image');

const PROMPTS_DIR = path.join(__dirname, 'prompts-tip');
const OUTPUT_DIR = path.join(__dirname, 'output');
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
```

- [ ] **Step 2: Add `htmlToText`, `fetchUrl`, and `callToolFunction`**

Append to `tips-with-image.js`:

```javascript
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
```

- [ ] **Step 3: Add `getChatConfig` and `getPublishConfig`**

```javascript
function getChatConfig() {
  const env = loadEnv(path.join(__dirname, '.env'));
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
  const env = loadEnv(path.join(__dirname, '.env'));
  const apiKey = env.PUBLISH_POST_API_KEY;

  if (!apiKey) {
    throw new Error('PUBLISH_POST_API_KEY not found in .env');
  }

  return { apiKey, baseUrl: PUBLISH_BASE_URL };
}
```

- [ ] **Step 4: Add `callModel`, `callModelWithTools`, `extractFencedBlock`**

```javascript
async function callModel(config, systemContent, userContent) {
  const response = await fetch(`${config.baseUrl}${config.completionsPath}`, {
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
    const response = await fetch(`${config.baseUrl}${config.completionsPath}`, {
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
```

- [ ] **Step 5: Add a temporary `main()` so the file is runnable, then verify syntax**

```javascript
async function main() {
  console.log('scaffolding ok');
}

main().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
```

Run: `node --check tips-with-image.js`
Expected: no output (exit code 0)

Run: `node tips-with-image.js`
Expected: `scaffolding ok`

- [ ] **Step 6: Commit**

```bash
git add tips-with-image.js
git commit -m "feat: scaffold tips-with-image.js chat/tool-loop helpers"
```

---

### Task 2: Tip content pipeline

**Files:**
- Modify: `tips-with-image.js`

- [ ] **Step 1: Add `improvePrompt`, `writeTip`, `humanizeTip`, `buildTipMetadata`, `textToHtml`**

Insert these functions after `extractFencedBlock` (before the temporary `main`):

```javascript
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
```

- [ ] **Step 2: Verify syntax**

Run: `node --check tips-with-image.js`
Expected: no output (exit code 0)

- [ ] **Step 3: Commit**

```bash
git add tips-with-image.js
git commit -m "feat: add tip content pipeline (write, humanize, metadata, html)"
```

---

### Task 3: Image pipeline (reused from post-with-image.js)

**Files:**
- Modify: `tips-with-image.js`

- [ ] **Step 1: Add `buildIllustrationPrompt`, `selectImagePromptSkills`, `selectFeaturedImage`, `generateIllustratedImages`**

Insert after `textToHtml`:

```javascript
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
```

Note: `selectFeaturedImage` and `generateIllustratedImages` are the same logic as `post-with-image.js`,
just with the parameter renamed from `finalPost` to `finalTip` for clarity in this file — behavior is
identical.

- [ ] **Step 2: Verify syntax**

Run: `node --check tips-with-image.js`
Expected: no output (exit code 0)

- [ ] **Step 3: Commit**

```bash
git add tips-with-image.js
git commit -m "feat: add image-prompt selection and generation pipeline"
```

---

### Task 4: Tips API integration (upload-image + create tip)

**Files:**
- Modify: `tips-with-image.js`

- [ ] **Step 1: Add `uploadTipImage` and `publishTip`**

Insert after `generateIllustratedImages`:

```javascript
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
```

`image.js`'s `generateImage` only ever writes `.png` or `.jpg` files (see `compressToLimit` in
`image.js:14-36`), both of which are in the upload endpoint's allowed-type list
(`image/jpeg`, `image/png`, `image/webp`, `image/gif` — see
`home/server/utils/s3ImageUpload.ts:5-10`), so the two-branch `contentType` check above covers
every file this pipeline can produce.

- [ ] **Step 2: Verify syntax**

Run: `node --check tips-with-image.js`
Expected: no output (exit code 0)

- [ ] **Step 3: Commit**

```bash
git add tips-with-image.js
git commit -m "feat: add tips API upload-image and create-tip calls"
```

---

### Task 5: Pipeline orchestration and queue processing

**Files:**
- Modify: `tips-with-image.js`

- [ ] **Step 1: Add `runTipPipeline`, `listFiles`, `processPromptFile`**

Insert after `publishTip`:

```javascript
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
```

- [ ] **Step 2: Verify syntax**

Run: `node --check tips-with-image.js`
Expected: no output (exit code 0)

- [ ] **Step 3: Commit**

```bash
git add tips-with-image.js
git commit -m "feat: add tip pipeline orchestration and queue file processing"
```

---

### Task 6: CLI entrypoint and queue wiring

**Files:**
- Modify: `tips-with-image.js`

- [ ] **Step 1: Replace the temporary `main()` from Task 1 with the real CLI entrypoint**

Replace:

```javascript
async function main() {
  console.log('scaffolding ok');
}

main().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
```

with:

```javascript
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
```

- [ ] **Step 2: Verify syntax**

Run: `node --check tips-with-image.js`
Expected: no output (exit code 0)

- [ ] **Step 3: Run against an empty queue — confirms wiring without touching any API or spending quota**

Run: `cd /mnt/data/sources/tryyourideas/web/generate-posts && node tips-with-image.js`
Expected:
```
No prompts to process.
```

Also confirms `prompts-tip/pending`, `prompts-tip/in-progress`, `prompts-tip/done` were created on
disk (`ls prompts-tip`).

- [ ] **Step 4: Run with each flag against the still-empty queue, to confirm argument parsing doesn't throw**

Run: `node tips-with-image.js --no-post`
Expected: `No prompts to process.`

Run: `node tips-with-image.js --image-only`
Expected: `No prompts to process.`

- [ ] **Step 5: Commit**

```bash
git add tips-with-image.js
git commit -m "feat: add tips-with-image.js CLI entrypoint and queue bootstrap"
```

---

### Task 7: Documentation

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Add a `tips-with-image.js` section**

In `README.md`, immediately after the existing `### post-with-video.js — post + video pipeline`
section and its closing code block (the section ends right before the `## Setup`-level next
heading, if any — insert this as its own `###` section following the same structure as the
`post-with-image.js` section), add:

```markdown
### `tips-with-image.js` — tip + image pipeline

Processes queued prompt files into a short, practical tip with an accompanying illustration, and
(by default) publishes the result as a draft tip via the `home` project's Tips API
(`POST /admin/tips`, on the same host and using the same admin bearer token as
`post-with-image.js`'s news publishing).

```
node tips-with-image.js [--no-post] [--image-only]
```

- `--no-post` — skip publishing; still generates and saves the tip text, metadata, and image.
- `--image-only` — skip the whole tip pipeline (prompt improvement, tip writing, humanizing,
  metadata, publishing). The raw prompt file's text is used both to select and to feed the
  image-prompt skill(s) in place of a finished tip, and only the resulting image(s) are generated
  and saved. Implies no publish, regardless of `--no-post`.

**What it does, per queued prompt file (default, without `--image-only`):**
1. Improves the raw prompt (`prompt-improver` skill).
2. Writes a short, concrete tip (has access to a `fetch_url` tool for pulling in web content).
3. Humanizes the draft (`humanizer` skill).
4. Generates the tip's `title`.
5. Selects and runs image-prompt skill(s) the same way `post-with-image.js` does, generating a
   1:1 illustration for the tip.
6. Unless `--no-post` is passed: if more than one image was generated, the chat model picks the
   featured one; uploads it via `POST /admin/tips/upload-image`, then creates the tip (`draft`
   status) via `POST /admin/tips` with `Authorization: Bearer $PUBLISH_POST_API_KEY`.

**Queue:** drop a `.txt`/`.md` file with a raw prompt into `prompts-tip/pending/`. The script moves
it through `prompts-tip/in-progress/` and finally `prompts-tip/done/` as it's processed; any file
left in `in-progress/` from an interrupted run is retried first on the next invocation.

**Output:** for each processed file `prompts-tip/pending/<name>`, results are written to
`output/<name>/`:
- `tip.md` — the finished tip text (skipped with `--image-only`)
- `tip-metadata.json` — `{ title }` (skipped with `--image-only`)
- `image-prompt.txt` — the illustration-style image prompt (when `post-illustration-prompt` is
  selected)
- `image-prompt-funny.txt` — the funny-style image prompt (when `funny-post-image-prompt` is
  selected)
- `image-<timestamp>-0.(png|jpg)` / `image-funny-<timestamp>-0.(png|jpg)` — the corresponding
  generated image(s)
```

- [ ] **Step 2: Update the `PUBLISH_POST_API_KEY` row in the `.env` variables table**

Find this row (near the top of `README.md`, in the setup table):

```markdown
| `PUBLISH_POST_API_KEY` | post-with-image | Bearer token for `POST https://tryyourideas.com/api/admin/news` |
```

Replace it with:

```markdown
| `PUBLISH_POST_API_KEY` | post-with-image, tips-with-image | Bearer token for `POST https://tryyourideas.com/api/admin/news` and the `/admin/tips*` routes (same admin API key is valid on every `/api/admin/*` route) |
```

- [ ] **Step 3: Commit**

```bash
git add README.md
git commit -m "docs: document tips-with-image.js pipeline"
```

---

### Task 8: Manual end-to-end verification (user-run, spends real API quota)

This task is **not** run automatically as part of implementation — it requires the user's own
`.env` credentials and, for the publish step, a reachable `home/` instance with the Tips API
deployed. Hand off to the user with these instructions:

- [ ] **Step 1: Image-only smoke test**

```bash
echo "A short tip about writing clear commit messages" > prompts-tip/pending/test-tip.txt
node tips-with-image.js --image-only
```

Expected: an image is generated and saved under `output/test-tip.txt/`, the prompt file moves to
`prompts-tip/done/test-tip.txt`, no network call is made to the Tips API.

- [ ] **Step 2: Full pipeline without publishing**

```bash
echo "A short tip about using few-shot examples in prompts" > prompts-tip/pending/test-tip-2.txt
node tips-with-image.js --no-post
```

Expected: `output/test-tip-2.txt/tip.md`, `tip-metadata.json`, and an image are created; no call to
`/admin/tips` or `/admin/tips/upload-image` is made.

- [ ] **Step 3: Full pipeline with publishing (only if a reachable `home/` instance + valid admin key are available)**

```bash
echo "A short tip about keeping prompts focused on one task" > prompts-tip/pending/test-tip-3.txt
node tips-with-image.js
```

Expected: the console logs `Published tip (draft): <title>`, and the tip appears in the `home`
admin Tips list with `status: draft` and the uploaded image attached.

- [ ] **Step 4: Clean up test artifacts**

```bash
rm -f prompts-tip/done/test-tip.txt prompts-tip/done/test-tip-2.txt prompts-tip/done/test-tip-3.txt
rm -rf output/test-tip.txt output/test-tip-2.txt output/test-tip-3.txt
```

(Do not commit these test artifacts or the `prompts-tip/done` files they'd leave behind.)

---

## Spec coverage check

- Content pipeline (prompt-improver → writeTip → humanizer → title extraction → HTML): Tasks 2, 5.
- Image pipeline reuse (selection, illustration prompt, generation, featured-image pick): Task 3.
- Tips API integration (upload-image multipart, create-tip): Task 4.
- Config reuse (`PUBLISH_POST_API_KEY` / `PUBLISH_BASE_URL`, no new env vars): Task 1 Step 3, Task 7
  Step 2.
- CLI flags (`--no-post`, `--image-only`, no `--social-post-only`): Task 6.
- Queue directory (`prompts-tip/{pending,in-progress,done}`) and output files: Tasks 1, 5, 6, 7.
- Documentation update: Task 7.
- Manual verification (per spec's Testing section, no automated suite): Task 8.
