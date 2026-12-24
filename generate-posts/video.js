import fs from 'fs';
import path from 'path';
import { loadEnv } from './env.js';

const MIN_DURATION_SECONDS = 2;
const MAX_DURATION_SECONDS = 10;
const DEFAULT_DURATION_SECONDS = 5;
const POLL_INTERVAL_MS = 15000;
const POLL_TIMEOUT_MS = 600000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function clampDuration(duration) {
  const value = Number(duration) || DEFAULT_DURATION_SECONDS;
  return Math.min(MAX_DURATION_SECONDS, Math.max(MIN_DURATION_SECONDS, Math.round(value)));
}

async function submitTask(baseUrl, generationPath, apiKey, model, prompt, duration) {
  const url = `${baseUrl}${generationPath}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      'X-DashScope-Async': 'enable',
    },
    body: JSON.stringify({
      model,
      input: { prompt },
      parameters: {
        resolution: '720P',
        ratio: '16:9',
        duration,
      },
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Task submission failed for model "${model}" at ${url} (${response.status}): ${text}`);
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
      return result.output;
    }
    if (status === 'FAILED' || status === 'UNKNOWN') {
      throw new Error(`Task ${taskId} failed: ${JSON.stringify(result.output)}`);
    }

    await sleep(POLL_INTERVAL_MS);
  }

  throw new Error(`Task ${taskId} timed out after ${POLL_TIMEOUT_MS}ms`);
}

async function generateVideo(prompt, outputDir, options = {}) {
  const env = loadEnv(path.join(import.meta.dirname, '.env'));
  const apiKey = env.ALIBABA_API_KEY;
  const baseUrl = env.ALIBABA_API_BASE_URL;
  const generationPath = env.ALIBABA_VIDEO_GENERATION_PATH;
  const taskStatusPath = env.ALIBABA_VIDEO_GENERATION_TASK_STATUS_PATH;
  const model = env.ALIBABA_VIDEO_MODEL;

  if (!apiKey) {
    throw new Error('ALIBABA_API_KEY not found in .env');
  }
  if (!baseUrl) {
    throw new Error('ALIBABA_API_BASE_URL not found in .env');
  }
  if (!generationPath) {
    throw new Error('ALIBABA_VIDEO_GENERATION_PATH not found in .env');
  }
  if (!taskStatusPath) {
    throw new Error('ALIBABA_VIDEO_GENERATION_TASK_STATUS_PATH not found in .env');
  }
  if (!model) {
    throw new Error('ALIBABA_VIDEO_MODEL not found in .env');
  }

  const duration = clampDuration(options.duration);

  const taskId = await submitTask(baseUrl, generationPath, apiKey, model, prompt, duration);

  const output = await pollTask(baseUrl, taskStatusPath, apiKey, taskId);
  const videoUrl = output.video_url || (output.results && output.results[0] && output.results[0].url);
  if (!videoUrl) {
    throw new Error(`No video_url in task result: ${JSON.stringify(output)}`);
  }

  fs.mkdirSync(outputDir, { recursive: true });

  const videoResponse = await fetch(videoUrl);
  if (!videoResponse.ok) {
    throw new Error(`Failed to download video from ${videoUrl}`);
  }
  const arrayBuffer = await videoResponse.arrayBuffer();

  const filename = `video-${Date.now()}.mp4`;
  const filePath = path.join(outputDir, filename);
  fs.writeFileSync(filePath, Buffer.from(arrayBuffer));

  return [filePath];
}

export { generateVideo };
