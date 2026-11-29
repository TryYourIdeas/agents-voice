import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { loadEnv } from './env.js';
import { chatDispatcher } from './http.js';

const MAX_IMAGE_BYTES = 900 * 1024;

async function compressToLimit(buffer, maxBytes) {
  const pngOutput = await sharp(buffer).png({ compressionLevel: 9 }).toBuffer();
  if (pngOutput.length <= maxBytes) {
    return { buffer: pngOutput, extension: 'png' };
  }

  const metadata = await sharp(buffer).metadata();
  let width = metadata.width;
  const qualities = [80, 65, 50, 35, 20];

  while (width >= 200) {
    for (const quality of qualities) {
      const jpegOutput = await sharp(buffer).resize({ width }).jpeg({ quality }).toBuffer();
      if (jpegOutput.length <= maxBytes) {
        return { buffer: jpegOutput, extension: 'jpg' };
      }
    }
    width = Math.round(width * 0.75);
  }

  const fallback = await sharp(buffer).resize({ width: 200 }).jpeg({ quality: 20 }).toBuffer();
  return { buffer: fallback, extension: 'jpg' };
}

async function requestImage(baseUrl, generationPath, apiKey, model, prompt) {
  const response = await fetch(`${baseUrl}${generationPath}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      input: { messages: [{ role: 'user', content: [{ text: prompt }] }] },
      parameters: {
        size: '1664*928',
        n: 1,
        watermark: false,
      },
    }),
    dispatcher: chatDispatcher,
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Image request failed for model "${model}" (${response.status}): ${text}`);
  }

  const result = await response.json();
  const choices = (result.output && result.output.choices) || [];
  const urls = [];
  for (const choice of choices) {
    const content = (choice.message && choice.message.content) || [];
    for (const part of content) {
      if (part.image) urls.push(part.image);
    }
  }
  if (urls.length === 0) {
    throw new Error(`No image in response: ${JSON.stringify(result)}`);
  }
  return urls;
}

async function generateImage(prompt, outputDir, options = {}) {
  const filePrefix = options.filePrefix || 'image';
  const env = loadEnv(path.join(import.meta.dirname, '.env'));
  const apiKey = env.ALIBABA_API_KEY;
  const baseUrl = env.ALIBABA_API_BASE_URL;
  const generationPath = env.ALIBABA_IMAGE_GENERATION_PATH;
  const model = env.ALIBABA_IMAGE_MODEL;

  if (!apiKey) {
    throw new Error('ALIBABA_API_KEY not found in .env');
  }
  if (!baseUrl) {
    throw new Error('ALIBABA_API_BASE_URL not found in .env');
  }
  if (!generationPath) {
    throw new Error('ALIBABA_IMAGE_GENERATION_PATH not found in .env');
  }
  if (!model) {
    throw new Error('ALIBABA_IMAGE_MODEL not found in .env');
  }

  const urls = await requestImage(baseUrl, generationPath, apiKey, model, prompt);

  fs.mkdirSync(outputDir, { recursive: true });

  const savedFiles = [];
  for (let i = 0; i < urls.length; i++) {
    const url = urls[i];

    const imageResponse = await fetch(url);
    if (!imageResponse.ok) {
      throw new Error(`Failed to download image from ${url}`);
    }
    const arrayBuffer = await imageResponse.arrayBuffer();
    const downloadedBuffer = Buffer.from(arrayBuffer);

    const { buffer, extension } = await compressToLimit(downloadedBuffer, MAX_IMAGE_BYTES);
    if (buffer.length > MAX_IMAGE_BYTES) {
      console.warn(`  [image] warning: could not compress under ${MAX_IMAGE_BYTES} bytes (got ${buffer.length})`);
    }

    const filename = `${filePrefix}-${Date.now()}-${i}.${extension}`;
    const filePath = path.join(outputDir, filename);
    fs.writeFileSync(filePath, buffer);
    savedFiles.push(filePath);
  }

  return savedFiles;
}

export { generateImage };
