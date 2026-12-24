// Page fetch for the writing model. The URL comes from a brief or from the model, so it may only reach public
// addresses: otherwise a brief could read services on the Compose network.
import { lookup as dnsLookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { Agent } from 'undici';

export const MAX_FETCH_CHARS = 24000;
const MAX_REDIRECTS = 5;
// A link in a brief must not stall the job queue or fill the memory.
const TIMEOUT_MS = 30_000;
const MAX_BODY_BYTES = 2_000_000;

const blocked = new BlockList();
for (const [net, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) blocked.addSubnet(net, prefix, 'ipv4');
for (const [net, prefix] of [
  ['::', 128], ['::1', 128], ['64:ff9b::', 96], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8],
] as const) blocked.addSubnet(net, prefix, 'ipv6');

export type Lookup = (host: string) => Promise<{ address: string; family: number }[]>;
export interface FetchDeps { lookup?: Lookup; fetchImpl?: typeof fetch }

const systemLookup: Lookup = (host) => dnsLookup(host, { all: true });

async function publicAddresses(host: string, lookup: Lookup): Promise<{ address: string; family: number }[]> {
  const family = isIP(host);
  const addresses = family ? [{ address: host, family }] : await lookup(host);
  for (const { address, family } of addresses) {
    if (blocked.check(address, family === 6 ? 'ipv6' : 'ipv4')) {
      throw new Error(`Address not allowed: ${host} is not a public address`);
    }
  }
  return addresses;
}

// Checks again when the socket connects, so a name that changes its answer between the two cannot pass.
function checkedDispatcher(lookup: Lookup): Agent {
  return new Agent({
    connect: {
      lookup: (host, options, callback) => {
        publicAddresses(host, lookup).then(
          (addresses) => {
            if (options.all) callback(null, addresses);
            else callback(null, addresses[0].address, addresses[0].family);
          },
          (err) => callback(err, '', 4),
        );
      },
    },
  });
}

export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style|head|noscript)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n\n')
    .trim();
}

async function readCapped(response: Response): Promise<{ raw: string; capped: boolean }> {
  const reader = response.body?.getReader();
  const decoder = new TextDecoder();
  let raw = '';
  let bytes = 0;
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    raw += decoder.decode(value, { stream: true });
    bytes += value.byteLength;
    if (bytes >= MAX_BODY_BYTES) {
      await reader.cancel();
      return { raw, capped: true };
    }
  }
  return { raw, capped: false };
}

export async function fetchUrl(url: string, deps: FetchDeps = {}) {
  const lookup = deps.lookup ?? systemLookup;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const dispatcher = checkedDispatcher(lookup);
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let target = new URL(url);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (target.protocol !== 'http:' && target.protocol !== 'https:') {
      throw new Error(`Address not allowed: only http and https, got ${target.protocol}`);
    }
    await publicAddresses(target.hostname.replace(/^\[|\]$/g, ''), lookup);

    console.log(`  [fetch_url] GET ${target.href}`);
    const response = await fetchImpl(target.href, { redirect: 'manual', dispatcher, signal } as RequestInit);
    const location = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && location) {
      target = new URL(location, target);
      continue;
    }

    const { raw, capped } = await readCapped(response);
    const contentType = response.headers.get('content-type') ?? '';
    const text = contentType.includes('html') ? htmlToText(raw) : raw;
    const truncated = capped || text.length > MAX_FETCH_CHARS;
    console.log(`  [fetch_url] <- status ${response.status}, ${text.length} chars${truncated ? ' (truncated)' : ''}`);
    return { status: response.status, truncated, content: text.slice(0, MAX_FETCH_CHARS) };
  }
  throw new Error(`Too many redirects: ${url}`);
}
