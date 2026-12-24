// Streamable HTTP (stateless) with a bearer token. Also serves the files of jobs.
import { createHash, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { loadEnv } from '../env.js';
import { createGenerators, type Generators } from './generators.ts';
import { createJobs, type Jobs } from './jobs.ts';
import { createMcpServer } from './tools.ts';

const CONTENT_TYPES: Record<string, string> = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.wav': 'audio/wav',
  '.json': 'application/json', '.md': 'text/markdown; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
};
const digest = (value: string) => createHash('sha256').update(value).digest();

export function createServer({ jobs, generators, token, allowedHostnames }: {
  jobs: Jobs;
  generators: Generators;
  token: string;
  allowedHostnames: string[];
}): http.Server {
  if (!token) throw new Error('GENERATION_MCP_TOKEN is not set');
  const expected = digest(`Bearer ${token}`);

  async function handle(req: http.IncomingMessage, res: http.ServerResponse) {
    const send = (status: number, body = '') => res.writeHead(status).end(body);
    // DNS rebinding: a web page that points its own name at this server sends that name as Host.
    const host = req.headers.host ?? '';
    if (!allowedHostnames.includes(host.replace(/:\d+$/, ''))) return send(403);
    const { pathname } = new URL(req.url ?? '/', 'http://server');
    if (pathname === '/health') return send(200, 'ok');
    if (!timingSafeEqual(digest(req.headers.authorization ?? ''), expected)) return send(401);

    const file = pathname.match(/^\/files\/([^/]+)\/([^/]+)$/);
    if (file && req.method === 'GET') {
      let filePath: string;
      try {
        filePath = jobs.file(file[1], file[2]);
      } catch {
        return send(404);
      }
      res.writeHead(200, { 'Content-Type': CONTENT_TYPES[path.extname(filePath)] ?? 'application/octet-stream' });
      return fs.createReadStream(filePath).pipe(res);
    }

    if (pathname !== '/mcp') return send(404);
    if (req.method !== 'POST') return send(405);
    const server = createMcpServer({ jobs, generators, fileUrl: (id, name) => `http://${host}/files/${id}/${name}` });
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => { void server.close(); });
    await server.connect(transport);
    await transport.handleRequest(req, res);
  }

  return http.createServer((req, res) => {
    handle(req, res).catch((err) => {
      console.error('[mcp]', (err as Error).message);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  });
}

if (import.meta.main) {
  const env = loadEnv(path.join(import.meta.dirname, '..', '.env'));
  const port = Number(process.env.GENERATION_MCP_PORT) || 3120;
  const token = process.env.GENERATION_MCP_TOKEN ?? '';
  const secrets = Object.entries(env).filter(([name]) => /KEY|SECRET|TOKEN/.test(name)).map(([, value]) => value);
  const server = createServer({
    jobs: createJobs(path.join(import.meta.dirname, '..', 'jobs'), [...secrets, token]),
    generators: createGenerators(env),
    token,
    allowedHostnames: ['localhost', '127.0.0.1', 'generation-mcp'],
  });
  server.listen(port, () => console.log(`Generation MCP server on :${port}`));
  process.on('SIGTERM', () => process.exit(0));
}
