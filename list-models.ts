import { join } from 'path';
import { loadEnv } from './env.js';

const REQUEST_TIMEOUT_MS = 30_000;

async function listModels(): Promise<string[]> {
  const env = loadEnv(join(import.meta.dirname, '.env'));
  const apiKey = env.ALIBABA_API_KEY;
  const baseUrl = env.ALIBABA_COMPATIBLE_BASE_URL;

  if (!apiKey) {
    throw new Error('ALIBABA_API_KEY not found in .env');
  }
  if (!baseUrl) {
    throw new Error('ALIBABA_COMPATIBLE_BASE_URL not found in .env');
  }

  const url = `${baseUrl}/models`;
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Listing models failed at ${url} (${response.status}): ${text}`);
  }

  const result = (await response.json()) as { data?: { id: string }[] };
  if (!Array.isArray(result.data)) {
    throw new Error(`Unexpected response from ${url}: ${JSON.stringify(result)}`);
  }

  return result.data.map((model) => model.id).sort();
}

async function main() {
  const models = await listModels();
  console.log(models.join('\n'));
}

main().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
