import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { writeArticle } from './article.ts';
import { buildUniqueSlug, loadPostAndSlug, slugify, writeSocialPost } from './social-post.ts';
import { writeTip } from './tip.ts';

const fake = (replies: string[]) => {
  const calls: string[] = [];
  const chat = (kind: string) => async (system: string, user: string) => {
    calls.push(`${kind}:${user}`);
    return replies.shift()!;
  };
  return { calls, chats: { plain: chat('plain'), tools: chat('tools') } };
};

describe('writeArticle', () => {
  it('calls the steps in order: improve, write with tools, humanize, metadata', async () => {
    const { calls, chats } = fake(['better', 'draft', 'final', '```json\n{"title":"My Title","description":"D"}\n```']);
    const onText = vi.fn();
    const article = await writeArticle(chats, 'raw', onText);
    expect(calls).toEqual(['plain:raw', 'tools:better', 'plain:draft', 'plain:final']);
    expect(onText).toHaveBeenCalledWith('final');
    expect(article).toMatchObject({ text: 'final', title: 'My Title', description: 'D' });
    expect(article.slug).toMatch(/^my-title-\d+$/);
  });

  it('throws when metadata has no title', async () => {
    const { chats } = fake(['b', 'd', 'f', '{}']);
    await expect(writeArticle(chats, 'raw')).rejects.toThrow('Article metadata missing title');
  });
});

describe('writeTip', () => {
  it('returns the humanized tip and its title', async () => {
    const { calls, chats } = fake(['better', 'draft', 'final', '{"title":"T"}']);
    await expect(writeTip(chats, 'raw')).resolves.toEqual({ text: 'final', title: 'T' });
    expect(calls[1]).toBe('tools:better');
  });
});

describe('writeSocialPost', () => {
  it('limits the social post to 500 words, then adds the link', async () => {
    const post = await writeSocialPost(async () => 'word '.repeat(600), 'article', 'https://x.test/a');
    const [body, link] = post.split('\n\n');
    expect(body.split(' ')).toHaveLength(500);
    expect(link).toBe('See full post in https://x.test/a');
  });
});

describe('slugs', () => {
  it('removes accents and symbols', () => {
    expect(slugify('¡Canción & Más!')).toBe('cancion-mas');
    expect(buildUniqueSlug('A b')).toMatch(/^a-b-\d+$/);
  });

  it('loadPostAndSlug reads post.md and the slug', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'post-'));
    expect(() => loadPostAndSlug(dir)).toThrow('No post.md');
    fs.writeFileSync(path.join(dir, 'post.md'), 'text\n');
    fs.writeFileSync(path.join(dir, 'metadata.json'), '{"slug":"s"}');
    expect(loadPostAndSlug(dir)).toEqual({ resolvedDir: dir, finalPost: 'text', slug: 's' });
  });
});
