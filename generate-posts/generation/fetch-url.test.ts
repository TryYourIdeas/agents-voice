import { describe, expect, it, vi } from 'vitest';
import { fetchUrl } from './fetch-url.ts';

const publicLookup = async () => [{ address: '93.184.216.34', family: 4 }];
const page = (body: string, init: ResponseInit = {}) =>
  new Response(body, { headers: { 'content-type': 'text/plain' }, ...init });

describe('fetchUrl', () => {
  it.each([
    'http://127.0.0.1/', 'http://10.0.0.1/', 'http://172.18.0.2:3401/', 'http://192.168.1.1/',
    'http://169.254.169.254/latest/meta-data', 'http://[::1]/', 'http://[::ffff:127.0.0.1]/',
    'file:///etc/passwd',
  ])('refuses loopback, private, link-local and non-http addresses: %s', async (url) => {
    const fetchImpl = vi.fn();
    await expect(fetchUrl(url, { fetchImpl })).rejects.toThrow(/not allowed/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('refuses a host name that resolves to a private address', async () => {
    const lookup = async () => [{ address: '172.18.0.3', family: 4 }];
    await expect(fetchUrl('http://whatsap:3401/', { lookup, fetchImpl: vi.fn() })).rejects.toThrow(/not allowed/);
  });

  it('refuses a redirect to a private address', async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/' } }));
    await expect(fetchUrl('http://example.com/', { lookup: publicLookup, fetchImpl })).rejects.toThrow(/not allowed/);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('truncates at 24000 characters', async () => {
    const result = await fetchUrl('http://example.com/', {
      lookup: publicLookup, fetchImpl: async () => page('a'.repeat(30000)),
    });
    expect(result.truncated).toBe(true);
    expect(result.content).toHaveLength(24000);
  });

  it('strips HTML', async () => {
    const result = await fetchUrl('http://example.com/', {
      lookup: publicLookup,
      fetchImpl: async () => page('<script>x()</script><p>Fish &amp; chips</p>', { headers: { 'content-type': 'text/html' } }),
    });
    expect(result.content).toBe('Fish & chips');
  });
});

describe('fetchUrl limits', () => {
  it('stops reading a very large body', async () => {
    let pulled = 0;
    const endless = new ReadableStream({
      pull(controller) { pulled++; controller.enqueue(new TextEncoder().encode('a'.repeat(65536))); },
    });
    const result = await fetchUrl('http://example.com/', {
      lookup: publicLookup, fetchImpl: async () => new Response(endless, { headers: { 'content-type': 'text/plain' } }),
    });
    expect(result.truncated).toBe(true);
    expect(pulled).toBeLessThan(100);
  }, 5000);

  it('gives the request a time limit', async () => {
    const fetchImpl = vi.fn(async (_url: unknown, _init?: RequestInit) => page('x'));
    await fetchUrl('http://example.com/', { lookup: publicLookup, fetchImpl });
    expect(fetchImpl.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
  });
});
