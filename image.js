const fs = require('fs');
const path = require('path');
const { loadEnv } = require('./env');

const POLL_INTERVAL_MS = 2000;
const POLL_TIMEOUT_MS = 120000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function submitTask(baseUrl, synthesisPath, apiKey, prompt) {
  const response = await fetch(`${baseUrl}${synthesisPath}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      'X-DashScope-Async': 'enable',
    },
    body: JSON.stringify({
      model: 'qwen-image-plus',
      input: { prompt },
      parameters: {
        size: '1664*928',
        n: 1,
        prompt_extend: true,
        watermark: false,
      },
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Task submission failed (${response.status}): ${text}`);
  }

  const result = await response.json();
  const taskId = result.output && result.output.task_id;
  if (!taskId) {
    throw new Error(`No task_id in response: ${JSON.stringify(result)}`);
  }
  return taskId;
}

async function pollTask(baseUrl, taskStatusPath, apiKey, taskId) {
  const deadline = Date.now() + POLL_TIMEOUT_MS;

  while (Date.now() < deadline) {
    const response = await fetch(`${baseUrl}${taskStatusPath}/${taskId}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Task polling failed (${response.status}): ${text}`);
    }

    const result = await response.json();
    const status = result.output && result.output.task_status;

    if (status === 'SUCCEEDED') {
      return result.output.results;
    }
    if (status === 'FAILED' || status === 'UNKNOWN') {
      throw new Error(`Task ${taskId} failed: ${JSON.stringify(result.output)}`);
    }

    await sleep(POLL_INTERVAL_MS);
  }

  throw new Error(`Task ${taskId} timed out after ${POLL_TIMEOUT_MS}ms`);
}

async function generateImage(prompt, outputDir) {
  const env = loadEnv(path.join(__dirname, '.env'));
  const apiKey = env.ALIBABA_API_KEY;
  const baseUrl = env.ALIBABA_API_BASE_URL;
  const synthesisPath = env.ALIBABA_IMAGE_SYNTHESIS_PATH;
  const taskStatusPath = env.ALIBABA_TASK_STATUS_PATH;

  if (!apiKey) {
    throw new Error('ALIBABA_API_KEY not found in .env');
  }
  if (!baseUrl) {
    throw new Error('ALIBABA_API_BASE_URL not found in .env');
  }
  if (!synthesisPath) {
    throw new Error('ALIBABA_IMAGE_SYNTHESIS_PATH not found in .env');
  }
  if (!taskStatusPath) {
    throw new Error('ALIBABA_TASK_STATUS_PATH not found in .env');
  }

  const taskId = await submitTask(baseUrl, synthesisPath, apiKey, prompt);

  const results = await pollTask(baseUrl, taskStatusPath, apiKey, taskId);
  if (!Array.isArray(results) || results.length === 0) {
    throw new Error(`No results returned for task ${taskId}`);
  }

  fs.mkdirSync(outputDir, { recursive: true });

  const savedFiles = [];
  for (let i = 0; i < results.length; i++) {
    const url = results[i].url;
    if (!url) {
      throw new Error(`Result entry has no url: ${JSON.stringify(results[i])}`);
    }

    const imageResponse = await fetch(url);
    if (!imageResponse.ok) {
      throw new Error(`Failed to download image from ${url}`);
    }
    const arrayBuffer = await imageResponse.arrayBuffer();

    const filename = `image-${Date.now()}-${i}.png`;
    const filePath = path.join(outputDir, filename);
    fs.writeFileSync(filePath, Buffer.from(arrayBuffer));
    savedFiles.push(filePath);
  }

  return savedFiles;
}

module.exports = { generateImage };
