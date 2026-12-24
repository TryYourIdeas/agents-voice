// One MCP tool for each generation. A generation starts a job; get_job reports it.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { buildUniqueSlug } from '../generation/social-post.ts';
import type { Generators } from './generators.ts';
import type { JobRun, Jobs } from './jobs.ts';

const MAX_WAIT_SECONDS = 50; // MCP clients commonly stop a request at 60 s.
const text = z.string().trim().min(1).max(50_000);
const answer = (value: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(value) }] });

export function createMcpServer({ jobs, generators, fileUrl }: {
  jobs: Jobs;
  generators: Generators;
  fileUrl: (jobId: string, name: string) => string;
}): McpServer {
  const server = new McpServer({ name: 'generation', version: '1.0.0' });

  const generation = <Shape extends z.ZodRawShape>(
    name: string, description: string, inputSchema: Shape,
    run: (args: z.output<z.ZodObject<Shape>>, progress: string) => JobRun,
  ) => {
    server.registerTool(
      name,
      { description: `${description} Returns a job id: call get_job for the result.`, inputSchema },
      (async (args: z.output<z.ZodObject<Shape>>) =>
        answer(jobs.request(name, run(args, `Running ${name}`)))) as never,
    );
  };
  const step = (progress: string, work: (dir: string) => Promise<Record<string, unknown>>): JobRun =>
    async (dir, report) => {
      report(progress);
      return work(dir);
    };

  generation('write_article', 'Write a news article from a brief (the brief can name a URL).', { brief: text },
    ({ brief }, progress) => step(progress, async () => ({ ...(await generators.article(brief)) })));
  generation('write_social_post', 'Write a social network post for an article, ending with its link.',
    { article: text, link: z.url() },
    ({ article, link }, progress) => step(progress, async () => ({ text: await generators.socialPost(article, link) })));
  generation('write_tip', 'Write one short practical tip from a brief.', { brief: text },
    ({ brief }, progress) => step(progress, async () => ({ ...(await generators.tip(brief)) })));
  generation('generate_image', 'Generate an illustration for a text.',
    { text, style: z.enum(['serious', 'funny']).optional() },
    (args, progress) => step(progress, async (dir) => {
      await generators.image(args.text, args.style, dir);
      return {};
    }));
  generation('generate_video', 'Generate a short video clip for a text.',
    { text, duration: z.number().min(2).max(10).optional().describe('seconds') },
    (args, progress) => step(progress, async (dir) => {
      await generators.video(args.text, args.duration, dir);
      return {};
    }));
  generation('generate_animation', 'Make a narrated animated video for an article. Takes 10 minutes or more.',
    { article: text },
    ({ article }, progress) => step(progress, async (dir) => {
      await generators.animation(article, dir);
      return {};
    }));

  server.registerTool('publish_draft', {
    description: 'Publish an article or a tip on tryyourideas.com as a DRAFT, with the image of a finished ' +
      'generate_image job. Use only when the user asked to publish.',
    inputSchema: {
      kind: z.enum(['article', 'tip']),
      title: z.string().trim().min(1).max(200),
      body: text.describe('plain text; blank lines separate paragraphs'),
      image_job_id: z.string(),
      slug: z.string().regex(/^[a-z0-9-]{1,100}$/).optional().describe('article only: the slug write_article returned'),
      description: z.string().max(200).optional().describe('article only: one-sentence summary'),
    },
  }, async ({ kind, title, body, image_job_id, slug: given, description }) => {
    const job = await jobs.get(image_job_id);
    const image = job.status === 'done' && job.files.find((name) => /^image.*\.(png|jpg)$/.test(name));
    if (!image) throw new Error(`Job ${image_job_id} has no image (status: ${job.status})`);
    const draft = { title, text: body, imagePath: jobs.file(job.id, image) };
    if (kind === 'article') {
      const { slug } = await generators.publishArticle({ ...draft, description, slug: given ?? buildUniqueSlug(title) });
      return answer({ status: 'draft', slug });
    }
    const { id } = await generators.publishTip(draft);
    return answer({ status: 'draft', id });
  });

  server.registerTool('get_job', {
    description: 'Status, progress, result and file links of a generation job.',
    inputSchema: {
      id: z.string(),
      wait_seconds: z.number().min(0).max(MAX_WAIT_SECONDS).optional().describe('wait this long for the end'),
    },
  }, async ({ id, wait_seconds }) => {
    const job = await jobs.get(id, wait_seconds);
    return answer({ ...job, files: job.files.map((name) => ({ name, url: fileUrl(job.id, name) })) });
  });

  return server;
}
