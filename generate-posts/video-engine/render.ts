import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import path from 'node:path';
import { chromium } from 'playwright';
import type { Page } from 'playwright';
import type { Timeline, VideoConfig } from './types.ts';

const ORIGIN = 'http://stage.local';
// Partial repaints can shift antialiasing by one colour level, so the same time would not give the same image.
const LAUNCH_ARGS = ['--disable-partial-raster'];
const STAGE_DIR = path.join(import.meta.dirname, 'stage');
const FONT_DIR = path.join(import.meta.dirname, 'assets', 'fonts');
const CHARACTER_DIR = path.join(import.meta.dirname, '..', 'assets', 'characters');
const BRAND_DIR = path.join(import.meta.dirname, '..', 'assets', 'brand');
/** The folders whose modules the page may load, by the address it asks for. */
const MODULE_DIRS: Record<string, string> = { '/stage/': STAGE_DIR, '/assets/characters/': CHARACTER_DIR, '/assets/brand/': BRAND_DIR };

export interface Stage {
  page: Page;
  /** A PNG of the frame at this time. */
  frame(timeMs: number): Promise<Buffer>;
  close(): Promise<void>;
}

const shell = (family: string) => `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: "${family}"; font-weight: 400; src: url(/fonts/NotoSans-Regular.ttf); }
@font-face { font-family: "${family}"; font-weight: 700; src: url(/fonts/NotoSans-Bold.ttf); }
html, body { margin: 0; overflow: hidden; }
svg { display: block; text-rendering: geometricPrecision; }
</style><body><script type="module" src="/stage/main.ts"></script></body>`;

/** Serves the page from disk. Every other request is refused, so rendering never touches the network. */
async function serve(page: Page, family: string, failures: string[]): Promise<void> {
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    const name = path.basename(url.pathname);
    if (url.origin === ORIGIN) {
      if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: shell(family) });
      if (url.pathname === `/fonts/${name}` && fs.existsSync(path.join(FONT_DIR, name))) {
        return route.fulfill({ contentType: 'font/ttf', body: fs.readFileSync(path.join(FONT_DIR, name)) });
      }
      const [prefix, dir] = Object.entries(MODULE_DIRS).find(([start]) => url.pathname.startsWith(start)) ?? [];
      const file = dir && path.resolve(dir, url.pathname.slice(prefix!.length));
      if (file && file.startsWith(dir + path.sep) && fs.existsSync(file)) {
        return route.fulfill({ contentType: 'text/javascript', body: stripTypeScriptTypes(fs.readFileSync(file, 'utf8')) });
      }
    }
    failures.push(`Blocked request: ${url.href}`);
    return route.abort();
  });
}

export async function openStage(timeline: Timeline, config: VideoConfig): Promise<Stage> {
  const browser = await chromium.launch({ args: LAUNCH_ARGS });
  try {
    const page = await browser.newPage({ viewport: { width: timeline.width, height: timeline.height }, deviceScaleFactor: 1 });
    const failures: string[] = [];
    page.on('pageerror', (err) => failures.push(err.message));
    page.on('console', (message) => { if (message.type() === 'error') failures.push(message.text()); });
    const check = () => {
      if (failures.length) throw new Error(`The animation page failed: ${failures.join('; ')}`);
    };
    await serve(page, config.style.fontFamily, failures);
    await page.goto(`${ORIGIN}/`);
    check();
    await page.waitForFunction(() => 'stage' in window, undefined, { timeout: 15000 });
    await page.evaluate((input) => (window as any).stage.load(input), { timeline, style: config.style, camera: config.camera, brand: config.brand });
    check();
    return {
      page,
      async frame(timeMs) {
        await page.evaluate((t) => (window as any).stage.seek(t), timeMs);
        const png = await page.screenshot({ type: 'png' });
        check();
        return png;
      },
      close: () => browser.close(),
    };
  } catch (err) {
    await browser.close();
    throw err;
  }
}

/** Writes a silent MP4. The file appears only when every frame has been encoded. */
export async function renderVideo(
  timeline: Timeline, config: VideoConfig, outFile: string, onProgress?: (done: number, total: number) => void,
): Promise<void> {
  const stage = await openStage(timeline, config);
  const partial = `${outFile}.part.mp4`;
  const ffmpeg = spawn('ffmpeg', [
    '-y', '-v', 'error', '-f', 'image2pipe', '-framerate', String(timeline.fps), '-c:v', 'png', '-i', '-',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', partial,
  ], { stdio: ['pipe', 'ignore', 'pipe'] });
  let stderr = '';
  ffmpeg.stderr.on('data', (data) => { stderr += data; });
  // A broken pipe is reported through ffmpeg's exit code and message.
  ffmpeg.stdin.on('error', () => {});
  const exit = new Promise<number | null>((resolve, reject) => {
    ffmpeg.on('error', reject);
    ffmpeg.on('close', resolve);
  });
  exit.catch(() => {});

  try {
    for (let i = 0; i < timeline.frameCount; i++) {
      const png = await stage.frame((i * 1000) / timeline.fps);
      if (ffmpeg.exitCode !== null) break;
      if (!ffmpeg.stdin.write(png)) await Promise.race([once(ffmpeg.stdin, 'drain'), exit]);
      onProgress?.(i + 1, timeline.frameCount);
    }
    ffmpeg.stdin.end();
    const code = await exit;
    if (code !== 0) throw new Error(`ffmpeg failed to encode the video (exit ${code}): ${stderr.trim()}`);
    fs.renameSync(partial, outFile);
  } catch (err) {
    ffmpeg.kill('SIGKILL');
    await exit.catch(() => {});
    fs.rmSync(partial, { force: true });
    throw err;
  } finally {
    await stage.close();
  }
}
