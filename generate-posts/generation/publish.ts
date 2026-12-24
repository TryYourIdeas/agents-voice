// Publication on the site. It only makes drafts: news articles by status, tips because the API creates them so.
import fs from 'node:fs';
import path from 'node:path';
import { uploadFile } from '../s3.js';

export const PUBLISH_BASE_URL = 'https://tryyourideas.com/api';
export interface PublishConfig { apiKey: string; baseUrl: string; author?: string }

export function readPublishConfig(env: Record<string, string>): PublishConfig {
  if (!env.PUBLISH_POST_API_KEY) throw new Error('PUBLISH_POST_API_KEY not found in .env');
  return { apiKey: env.PUBLISH_POST_API_KEY, baseUrl: PUBLISH_BASE_URL, author: env.PUBLISH_POST_AUTHOR };
}

function textToHtml(text: string): string {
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

async function send(cfg: PublishConfig, fetchImpl: typeof fetch, route: string, what: string, body: BodyInit) {
  const headers: Record<string, string> = { Authorization: `Bearer ${cfg.apiKey}` };
  if (typeof body === 'string') headers['Content-Type'] = 'application/json';
  const response = await fetchImpl(`${cfg.baseUrl}${route}`, { method: 'POST', headers, body });
  if (!response.ok) throw new Error(`${what} failed (${response.status}): ${await response.text()}`);
  return response.json();
}

export async function publishArticleDraft(
  cfg: PublishConfig,
  article: { title: string; slug: string; text: string; description?: string; imagePath: string },
  deps: { fetchImpl?: typeof fetch; upload?: (file: string) => Promise<string> } = {},
) {
  const image = await (deps.upload ?? uploadFile)(article.imagePath);
  return send(cfg, deps.fetchImpl ?? fetch, '/admin/news', 'Publish request', JSON.stringify({
    title: article.title,
    slug: article.slug,
    bodyHtml: textToHtml(article.text),
    image,
    status: 'draft',
    description: article.description || undefined,
    author: cfg.author || undefined,
  }));
}

export async function publishTipDraft(
  cfg: PublishConfig,
  tip: { title: string; text: string; imagePath: string },
  deps: { fetchImpl?: typeof fetch } = {},
) {
  const fetchImpl = deps.fetchImpl ?? fetch;
  console.log('Uploading tip image...');
  const type = path.extname(tip.imagePath).toLowerCase() === '.png' ? 'image/png' : 'image/jpeg';
  const form = new FormData();
  form.append('file', new Blob([fs.readFileSync(tip.imagePath)], { type }), path.basename(tip.imagePath));
  const uploaded = await send(cfg, fetchImpl, '/admin/tips/upload-image', 'Tip image upload', form);
  if (!uploaded.url) throw new Error(`Tip image upload response missing "url": ${JSON.stringify(uploaded)}`);

  return send(cfg, fetchImpl, '/admin/tips', 'Publish tip request',
    JSON.stringify({ title: tip.title, bodyHtml: textToHtml(tip.text), image: uploaded.url }));
}
