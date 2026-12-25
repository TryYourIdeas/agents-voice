import fs from 'node:fs';
import path from 'node:path';
import type { Chat } from './llm.ts';
import { extractFencedBlock } from './writing.ts';

export const SITE_BASE_URL = 'https://www.tryyourideas.com';
export const articleUrl = (slug: string): string => `${SITE_BASE_URL}/news/${slug}`;

const MAX_WORDS = 500;

export function slugify(title: string): string {
  return title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function buildUniqueSlug(title: string): string {
  return `${slugify(title).replace(/-+$/, '')}-${Date.now()}`;
}

function limitWords(text: string, max: number): string {
  const words = text.trim().split(/\s+/);
  return words.length <= max ? text.trim() : words.slice(0, max).join(' ');
}

export async function writeSocialPost(chat: Chat, article: string, link: string): Promise<string> {
  const system =
    'You write short teaser versions of news articles for social networks (X/Twitter, LinkedIn, Facebook). ' +
    `Given the full article text below, write a condensed, engaging version in no more than ${MAX_WORDS} ` +
    'words that captures the key point and hooks the reader. Respond with ONLY the social post text — no ' +
    'headers, no commentary, no markdown fences, no links or calls to action (a link will be appended separately).';
  const reply = await chat(system, article);
  return `${limitWords(extractFencedBlock(reply), MAX_WORDS)}\n\nSee full post in ${link}`;
}

export function writeSocialPostFile(outputDir: string, socialPost: string): string {
  const file = path.join(outputDir, 'post-for-social-networks.md');
  fs.writeFileSync(file, `${socialPost.trim()}\n`);
  return file;
}

export function loadPostAndSlug(postDir: string) {
  const resolvedDir = path.resolve(postDir);
  if (!fs.existsSync(resolvedDir) || !fs.statSync(resolvedDir).isDirectory()) {
    throw new Error(`Post directory not found: ${resolvedDir}`);
  }
  const postPath = path.join(resolvedDir, 'post.md');
  if (!fs.existsSync(postPath)) throw new Error(`No post.md found in ${resolvedDir}`);
  const metadataPath = path.join(resolvedDir, 'metadata.json');
  if (!fs.existsSync(metadataPath)) throw new Error(`No metadata.json found in ${resolvedDir}`);

  let metadata: { slug?: string };
  try {
    metadata = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));
  } catch (err) {
    throw new Error(`Could not parse metadata.json in ${resolvedDir}: ${(err as Error).message}`);
  }
  if (!metadata.slug) throw new Error(`metadata.json in ${resolvedDir} is missing a "slug" field`);
  return { resolvedDir, finalPost: fs.readFileSync(postPath, 'utf8').trim(), slug: metadata.slug };
}
