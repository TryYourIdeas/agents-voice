import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { generateImages, selectFeaturedImage } from './image.ts';
import { publishArticleDraft, publishTipDraft } from './publish.ts';
import { generateClip } from './video.ts';

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'media-'));
const generateImage = vi.fn(async (_p: string, out: string, o: { filePrefix: string }) => [path.join(out, `${o.filePrefix}.png`)]);

describe('generateImages', () => {
  it('style serious skips the selection call', async () => {
    const out = dir();
    const chat = vi.fn(async () => '```\nA scene\n```');
    const [image] = await generateImages(chat, { request: 'r', sourceText: 's', outputDir: out, style: 'serious' }, { generateImage });
    expect(chat).toHaveBeenCalledTimes(1);
    expect(image.role).toBe('image-prompt');
    expect(fs.readFileSync(path.join(out, 'image-prompt.txt'), 'utf8')).toBe('A scene\n');
  });

  it('style funny names the files for the style', async () => {
    const [image] = await generateImages(async () => 'x', { request: 'r', sourceText: 's', outputDir: dir(), style: 'funny' }, { generateImage });
    expect(image.files[0]).toMatch(/image-funny\.png$/);
    expect(image.promptPath).toMatch(/image-prompt-funny\.txt$/);
  });

  it('falls back to the serious style on a bad selection reply', async () => {
    const chat = vi.fn().mockResolvedValueOnce('not json').mockResolvedValue('A scene');
    const images = await generateImages(chat, { request: 'r', sourceText: 's', outputDir: dir() }, { generateImage });
    expect(images.map((i) => i.role)).toEqual(['image-prompt']);
  });

  it('asks which image is featured only when there are two', async () => {
    const images = [{ role: 'image-prompt', skillName: 'a', promptPath: '', files: [] }];
    const chat = vi.fn(async () => '"image-prompt-funny"');
    expect(await selectFeaturedImage(chat, 't', images, 'article')).toBe(images[0]);
    expect(chat).not.toHaveBeenCalled();
    const two = [...images, { role: 'image-prompt-funny', skillName: 'b', promptPath: '', files: [] }];
    expect(await selectFeaturedImage(chat, 't', two, 'tip')).toBe(two[1]);
  });
});

describe('generateClip', () => {
  it.each([[undefined, 10], [1, 2], [30, 10], [4.4, 4]])('clamps duration %s to %s seconds', async (duration, expected) => {
    const generateVideo = vi.fn(async () => ['v.mp4']);
    const chat = vi.fn(async () => 'A clip');
    await generateClip(chat, { sourceText: 's', outputDir: dir(), duration }, { generateVideo });
    expect(generateVideo.mock.calls[0]).toMatchObject(['A clip', expect.any(String), { duration: expected }]);
    expect(chat.mock.calls[0]).toMatchObject([expect.stringContaining(`${expected}-second`), 's']);
  });
});

describe('publication', () => {
  const cfg = { apiKey: 'k', baseUrl: 'http://site.test/api', author: 'me' };

  it('sends an article as a draft with an escaped body', async () => {
    const fetchImpl = vi.fn(async () => new Response('{"article":{"slug":"s"}}'));
    await publishArticleDraft(cfg, { title: 'T', slug: 's', text: 'a <b>\n\nc', imagePath: '/i.png' },
      { fetchImpl, upload: async () => 'http://img' });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://site.test/api/admin/news');
    expect(JSON.parse(init.body as string)).toEqual({
      title: 'T', slug: 's', bodyHtml: '<p>a &lt;b&gt;</p>\n<p>c</p>', image: 'http://img', status: 'draft', author: 'me',
    });
  });

  it('uploads the tip image, then creates the tip (a draft on the server)', async () => {
    const image = path.join(dir(), 'i.png');
    fs.writeFileSync(image, 'x');
    const onUploaded = vi.fn();
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(new Response('{"url":"http://img"}'))
      .mockResolvedValueOnce(new Response('{"tip":{"title":"T"}}'));
    await publishTipDraft(cfg, { title: 'T', text: 'body', imagePath: image }, { fetchImpl });
    expect(fetchImpl.mock.calls.map((c) => c[0])).toEqual(['http://site.test/api/admin/tips/upload-image', 'http://site.test/api/admin/tips']);
    expect(JSON.parse(fetchImpl.mock.calls[1][1].body)).toEqual({ title: 'T', bodyHtml: '<p>body</p>', image: 'http://img' });
  });

  it('reports the status of a failed publication', async () => {
    const fetchImpl = vi.fn(async () => new Response('nope', { status: 500 }));
    await expect(publishArticleDraft(cfg, { title: 'T', slug: 's', text: 't', imagePath: '/i' }, { fetchImpl, upload: async () => 'u' }))
      .rejects.toThrow('Publish request failed (500): nope');
  });
});
