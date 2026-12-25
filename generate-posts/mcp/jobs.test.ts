import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createJobs } from './jobs.ts';

const root = () => fs.mkdtempSync(path.join(os.tmpdir(), 'jobs-'));
const gate = () => {
  let open!: () => void;
  return { wait: new Promise<void>((resolve) => { open = resolve; }), open: () => open() };
};

describe('generation jobs', () => {
  it('runs one job at a time in order', async () => {
    const jobs = createJobs(root(), []);
    const first = gate();
    const order: string[] = [];
    const a = jobs.request('a', async () => { order.push('a start'); await first.wait; order.push('a end'); return {}; });
    const b = jobs.request('b', async () => { order.push('b start'); return {}; });
    expect((await jobs.get(b.id)).status).toBe('queued');
    first.open();
    expect((await jobs.get(b.id, 5)).status).toBe('done');
    expect(order).toEqual(['a start', 'a end', 'b start']);
    expect((await jobs.get(a.id)).status).toBe('done');
  });

  it('keeps progress, result and files', async () => {
    const jobs = createJobs(root(), []);
    const { id } = jobs.request('image', async (dir, progress) => {
      progress('Generating image...');
      fs.writeFileSync(path.join(dir, 'image-1.png'), 'x');
      return { prompt: 'p' };
    });
    const job = await jobs.get(id, 5);
    expect(job).toMatchObject({ kind: 'image', status: 'done', progress: 'Generating image...', result: { prompt: 'p' } });
    expect(job.files).toEqual(['image-1.png']);
    expect(fs.readFileSync(jobs.file(id, 'image-1.png'), 'utf8')).toBe('x');
  });

  it('get returns a running job when the wait time ends', async () => {
    const jobs = createJobs(root(), []);
    const held = gate();
    const { id } = jobs.request('a', async () => { await held.wait; return {}; });
    expect((await jobs.get(id, 0.05)).status).toBe('running');
    held.open();
  });

  it('marks running and queued jobs failed at start', async () => {
    const dir = root();
    const before = createJobs(dir, []);
    const held = gate();
    const a = before.request('a', async () => { await held.wait; return {}; });
    const b = before.request('b', async () => ({}));
    await before.get(a.id);
    const after = createJobs(dir, []);
    for (const { id } of [a, b]) {
      expect(await after.get(id)).toMatchObject({ status: 'failed', error: 'The server stopped before the job ended' });
    }
  });

  it.each(['../../.env', 'a/b', '..', ''])('refuses the job id %j', async (id) => {
    const jobs = createJobs(root(), []);
    await expect(jobs.get(id)).rejects.toThrow('Unknown job');
    expect(() => jobs.file(id, 'x')).toThrow('Unknown job');
  });

  it.each(['../job.json', 'job.json', '.env', 'a/b', 'narration'])('refuses the file name %j', async (name) => {
    const jobs = createJobs(root(), []);
    const { id } = jobs.request('a', async (dir) => { fs.mkdirSync(path.join(dir, 'narration')); return {}; });
    await jobs.get(id, 5);
    expect(() => jobs.file(id, name)).toThrow('Unknown file');
  });

  it('removes secret values from errors and cuts them at 500 characters', async () => {
    const jobs = createJobs(root(), ['sk-secret', '']);
    const { id } = jobs.request('a', async () => { throw new Error(`key sk-secret rejected ${'x'.repeat(900)}`); });
    const job = await jobs.get(id, 5);
    expect(job.status).toBe('failed');
    expect(job.error).toMatch(/^key \*\*\* rejected/);
    expect(job.error!.length).toBe(500);
  });
});

describe('generation jobs with a damaged folder', () => {
  it('starts when a job file is truncated', async () => {
    const dir = root();
    const bad = path.join(dir, '11111111-1111-1111-1111-111111111111');
    fs.mkdirSync(bad);
    fs.writeFileSync(path.join(bad, 'job.json'), '{"id":');
    const jobs = createJobs(dir, []);
    const { id } = jobs.request('a', async () => ({}));
    expect((await jobs.get(id, 5)).status).toBe('done');
  });

  it('runs the next job when the folder of a queued job was deleted', async () => {
    const dir = root();
    const jobs = createJobs(dir, []);
    const held = gate();
    jobs.request('a', async () => { await held.wait; return {}; });
    const gone = jobs.request('b', async () => ({}));
    const next = jobs.request('c', async () => ({}));
    fs.rmSync(path.join(dir, gone.id), { recursive: true });
    held.open();
    expect((await jobs.get(next.id, 5)).status).toBe('done');
  });
});
