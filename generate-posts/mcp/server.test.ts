import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Generators } from './generators.ts';
import { createJobs } from './jobs.ts';
import { createServer } from './server.ts';

const generators: Generators = {
  article: async () => ({ text: 'The article', title: 'T', slug: 't-1' }),
  socialPost: async (article, link) => `${article} ${link}`,
  tip: async () => ({ text: 'A tip', title: 'Tip' }),
  image: vi.fn(async (_text, _style, dir) => { fs.writeFileSync(path.join(dir, 'image-1.png'), 'png'); }),
  video: async () => {},
  animation: async () => {},
  publishArticle: vi.fn(async () => ({ slug: 'published-slug' })),
  publishTip: vi.fn(async () => ({ id: 7 })),
};

let server: http.Server;
let base: string;
let client: Client;
const AUTH = { Authorization: 'Bearer token-1' };

beforeAll(async () => {
  const jobs = createJobs(fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-')), []);
  server = createServer({ jobs, generators, token: 'token-1', allowedHostnames: ['127.0.0.1'] });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  client = new Client({ name: 't', version: '1' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: AUTH } }));
});
afterAll(async () => { await client.close(); server.close(); });

const call = async (name: string, args: Record<string, unknown>) => {
  const result = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
  const text = result.content[0].text;
  return { isError: result.isError ?? false, text, json: () => JSON.parse(text) };
};
const finished = async (id: string) => (await call('get_job', { id, wait_seconds: 5 })).json();

describe('generation MCP server', () => {
  it('lists the eight tools', async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      'generate_animation', 'generate_image', 'generate_video', 'get_job', 'publish_draft',
      'write_article', 'write_social_post', 'write_tip',
    ]);
  });

  it('answers 401 without the token on /mcp and /files', async () => {
    expect((await fetch(`${base}/mcp`, { method: 'POST' })).status).toBe(401);
    expect((await fetch(`${base}/files/x/y`)).status).toBe(401);
    expect((await fetch(`${base}/mcp`, { method: 'POST', headers: { Authorization: 'Bearer wrong' } })).status).toBe(401);
    expect((await fetch(`${base}/health`)).status).toBe(200);
  });

  it('rejects a foreign Host header', async () => {
    const status = await new Promise((resolve) => {
      http.get(`${base}/health`, { headers: { Host: 'evil.example' } }, (res) => { res.resume(); resolve(res.statusCode); });
    });
    expect(status).toBe(403);
  });

  it('write_article returns a job id and get_job returns the article', async () => {
    const { id } = (await call('write_article', { brief: 'b' })).json();
    expect(await finished(id)).toMatchObject({ status: 'done', result: { text: 'The article', title: 'T' } });
  });

  it('gives a link for each file, and the file with the token', async () => {
    const { id } = (await call('generate_image', { text: 'x', style: 'funny' })).json();
    const job = await finished(id);
    expect(job.files).toEqual([{ name: 'image-1.png', url: `${base}/files/${id}/image-1.png` }]);
    const file = await fetch(job.files[0].url, { headers: AUTH });
    expect([file.status, file.headers.get('content-type'), await file.text()]).toEqual([200, 'image/png', 'png']);
    expect((await fetch(`${base}/files/${id}/job.json`, { headers: AUTH })).status).toBe(404);
  });

  it('publish_draft takes the image from a job', async () => {
    const { id } = (await call('generate_image', { text: 'x' })).json();
    await finished(id);
    const done = await call('publish_draft', { kind: 'article', title: 'My T', body: 'B', image_job_id: id });
    expect(done.json()).toEqual({ status: 'draft', slug: 'published-slug' });
    expect(vi.mocked(generators.publishArticle).mock.calls[0][0]).toMatchObject({ title: 'My T', text: 'B' });
  });

  it('publish_draft keeps the slug and description of the article', async () => {
    const { id } = (await call('generate_image', { text: 'x' })).json();
    await finished(id);
    vi.mocked(generators.publishArticle).mockClear();
    await call('publish_draft', { kind: 'article', title: 'T', body: 'B', image_job_id: id, slug: 't-1', description: 'D' });
    expect(vi.mocked(generators.publishArticle).mock.calls[0][0]).toMatchObject({ slug: 't-1', description: 'D' });
  });

  it('publish_draft fails for a job with no image', async () => {
    const { id } = (await call('write_tip', { brief: 'b' })).json();
    await finished(id);
    const failed = await call('publish_draft', { kind: 'tip', title: 'T', body: 'B', image_job_id: id });
    expect(failed).toMatchObject({ isError: true, text: expect.stringContaining('has no image') });
    expect(generators.publishTip).not.toHaveBeenCalled();
  });

  it('reports an unknown job as a tool error', async () => {
    expect(await call('get_job', { id: '../../.env' })).toMatchObject({ isError: true, text: expect.stringContaining('Unknown job') });
  });
});
