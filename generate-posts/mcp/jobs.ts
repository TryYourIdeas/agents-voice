// GenerationJob: queued → running → done | failed. Jobs run one at a time; each keeps its state and files in
// <root>/<id>/.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface Job {
  id: string;
  kind: string;
  status: 'queued' | 'running' | 'done' | 'failed';
  progress: string;
  result?: Record<string, unknown>;
  error?: string;
  files: string[];
}
export type JobRun = (dir: string, progress: (line: string) => void) => Promise<Record<string, unknown>>;

const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const STATE_FILE = 'job.json';
const MAX_ERROR_CHARS = 500;
const MAX_WAIT_SECONDS = 60;

export function createJobs(root: string, secrets: string[]) {
  fs.mkdirSync(root, { recursive: true });
  const finished = new Map<string, Promise<void>>();
  let queue: Promise<void> = Promise.resolve();

  const dirOf = (id: string): string => {
    if (!ID.test(id) || !fs.existsSync(path.join(root, id, STATE_FILE))) throw new Error(`Unknown job: ${id}`);
    return path.join(root, id);
  };
  const read = (id: string): Job => JSON.parse(fs.readFileSync(path.join(dirOf(id), STATE_FILE), 'utf8'));
  // Written beside, then renamed: a stop in the middle of a write must not leave half a file.
  const write = (job: Job) => {
    const file = path.join(root, job.id, STATE_FILE);
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(job, null, 2));
    fs.renameSync(`${file}.tmp`, file);
  };
  const update = (id: string, change: Partial<Job>) => write({ ...read(id), ...change });
  const redact = (message: string) =>
    secrets.filter(Boolean).reduce((text, secret) => text.replaceAll(secret, '***'), message).slice(0, MAX_ERROR_CHARS);
  const filesIn = (dir: string) =>
    fs.readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && !entry.name.startsWith(STATE_FILE) && FILE_NAME.test(entry.name))
      .map((entry) => entry.name)
      .sort();

  for (const id of fs.readdirSync(root)) {
    if (!ID.test(id) || !fs.existsSync(path.join(root, id, STATE_FILE))) continue;
    try {
      const { status } = read(id);
      if (status === 'queued' || status === 'running') {
        update(id, { status: 'failed', error: 'The server stopped before the job ended' });
      }
    } catch (err) {
      console.error(`[job ${id}] unreadable, skipped: ${(err as Error).message}`);
    }
  }

  return {
    request(kind: string, run: JobRun): { id: string } {
      const id = randomUUID();
      const dir = path.join(root, id);
      fs.mkdirSync(dir);
      write({ id, kind, status: 'queued', progress: '', files: [] });
      queue = queue.then(async () => {
        update(id, { status: 'running' });
        try {
          const result = await run(dir, (progress) => update(id, { progress }));
          update(id, { status: 'done', result, files: filesIn(dir) });
        } catch (err) {
          console.error(`[job ${id}] ${kind} failed: ${redact((err as Error).message)}`);
          update(id, { status: 'failed', error: redact((err as Error).message), files: filesIn(dir) });
        }
      // Someone can delete the folder of a job: that must not stop the jobs after it.
      }).catch((err) => console.error(`[job ${id}] ${redact((err as Error).message)}`));
      finished.set(id, queue);
      return { id };
    },

    async get(id: string, waitSeconds = 0): Promise<Job> {
      read(id);
      const end = finished.get(id);
      if (end && waitSeconds > 0) {
        let timer: NodeJS.Timeout | undefined;
        const timeout = new Promise<void>((resolve) => {
          timer = setTimeout(resolve, Math.min(waitSeconds, MAX_WAIT_SECONDS) * 1000);
        });
        await Promise.race([end, timeout]);
        clearTimeout(timer);
      }
      return read(id);
    },

    file(id: string, name: string): string {
      const dir = dirOf(id);
      if (!filesIn(dir).includes(name)) throw new Error(`Unknown file: ${name}`);
      return path.join(dir, name);
    },
  };
}
export type Jobs = ReturnType<typeof createJobs>;
