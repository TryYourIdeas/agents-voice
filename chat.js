const fs = require('fs');
const path = require('path');
const { loadEnv } = require('./env');
const { readSkill } = require('./skills');
const { generateImage } = require('./image');

const PROMPTS_DIR = path.join(__dirname, 'prompts');
const OUTPUT_DIR = path.join(__dirname, 'output');
const PENDING_DIR = path.join(PROMPTS_DIR, 'pending');
const IN_PROGRESS_DIR = path.join(PROMPTS_DIR, 'in-progress');
const DONE_DIR = path.join(PROMPTS_DIR, 'done');
const MAX_TOOL_ITERATIONS = 5;
const MAX_FETCH_CHARS = 24000;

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

async function improvePrompt(config, rawPrompt) {
  const skill = readSkill('prompt-improver');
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
  const skill = readSkill('humanizer');
  const system =
    `${skill.instructions}\n\n` +
    'Invocation mode: Embedded mode. Output only the final rewritten text, nothing else.';
  return callModel(config, system, postText);
}

async function buildIllustrationPrompt(config, finalPost) {
  const skill = readSkill('post-illustration');
  const reply = await callModel(config, skill.instructions, finalPost);
  return extractFencedBlock(reply);
}

async function runPostPipeline(rawPrompt, outputDir) {
  const config = getChatConfig();

  console.log('Improving prompt...');
  const improvedPrompt = await improvePrompt(config, rawPrompt);

  console.log('Writing post...');
  const draftPost = await writePost(config, improvedPrompt);

  console.log('Humanizing post...');
  const finalPost = await humanizePost(config, draftPost);

  const postPath = path.join(outputDir, 'post.md');
  fs.writeFileSync(postPath, `${finalPost.trim()}\n`);

  console.log('Building illustration prompt...');
  const illustrationPrompt = await buildIllustrationPrompt(config, finalPost);

  const imagePromptPath = path.join(outputDir, 'image-prompt.txt');
  fs.writeFileSync(imagePromptPath, `${illustrationPrompt}\n`);

  console.log('Generating image...');
  const imageFiles = await generateImage(illustrationPrompt, outputDir);

  return { finalPost, postPath, imagePromptPath, imageFiles };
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

  const { finalPost, postPath, imagePromptPath, imageFiles } = await runPostPipeline(rawPrompt, outputDir);

  console.log('\n--- Post ---\n');
  console.log(finalPost);
  console.log(`\nSaved post to: ${postPath}`);
  console.log(`Saved image prompt to: ${imagePromptPath}`);
  for (const file of imageFiles) {
    console.log(`Saved image to: ${file}`);
  }

  const donePath = path.join(DONE_DIR, filename);
  fs.renameSync(filePath, donePath);
  console.log(`Moved prompt to: ${donePath}`);
}

async function main() {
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
