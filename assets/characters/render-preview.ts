// Draws every character in every action, using only this folder. It is also the smallest example of reuse.
// Usage: node assets/characters/render-preview.ts   (writes preview.png beside this file)
import fs from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import path from 'node:path';
import { chromium } from 'playwright';

const ORIGIN = 'http://characters.local';

const PAGE = `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#17294a">
<script type="module">
import { CHARACTER_ACTIONS, CHARACTER_KINDS, DEFAULT_THEME, characterCss, drawCharacter } from '/index.ts';
const NS = 'http://www.w3.org/2000/svg';
const node = (name, attrs, parent) => {
  const element = document.createElementNS(NS, name);
  for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, value);
  return parent.appendChild(element);
};
const cell = { width: 360, height: 500 };
const svg = node('svg', { width: CHARACTER_ACTIONS.length * cell.width, height: CHARACTER_KINDS.length * cell.height }, document.body);
document.head.appendChild(document.createElement('style')).textContent = characterCss(DEFAULT_THEME);
let drawn = 0;
CHARACTER_KINDS.forEach((kind, row) => CHARACTER_ACTIONS.forEach((action, column) => {
  const x = (column + 0.5) * cell.width;
  const feet = row * cell.height + 440;
  drawCharacter(node('g', { transform: 'translate(' + x + ' ' + feet + ')' }, svg), { id: kind, kind, action, position: 'left' }, DEFAULT_THEME);
  node('text', { x, y: feet + 42, fill: '#f4f1ea', 'font-family': 'sans-serif', 'font-size': 26, 'text-anchor': 'middle' }, svg).textContent = kind + ' · ' + action;
  drawn++;
}));
document.body.getBoundingClientRect();
for (const animation of document.getAnimations()) { animation.pause(); animation.currentTime = 700; }
window.drawn = drawn;
</script></body>`;

export async function renderPreview(): Promise<{ png: Buffer; drawn: number }> {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1800, height: 1000 } });
    const failures: string[] = [];
    page.on('pageerror', (err) => failures.push(err.message));
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.origin === ORIGIN && url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: PAGE });
      const file = path.join(import.meta.dirname, path.basename(url.pathname));
      if (url.origin === ORIGIN && file.endsWith('.ts') && fs.existsSync(file)) {
        return route.fulfill({ contentType: 'text/javascript', body: stripTypeScriptTypes(fs.readFileSync(file, 'utf8')) });
      }
      failures.push(`Blocked request: ${url.href}`);
      return route.abort();
    });
    await page.goto(`${ORIGIN}/`);
    await page.waitForFunction(() => 'drawn' in window, undefined, { timeout: 15000 });
    if (failures.length) throw new Error(failures.join('; '));
    const drawn = await page.evaluate(() => (window as unknown as { drawn: number }).drawn);
    return { png: await page.screenshot({ fullPage: true }), drawn };
  } finally {
    await browser.close();
  }
}

if (import.meta.main) {
  const file = path.join(import.meta.dirname, 'preview.png');
  fs.writeFileSync(file, (await renderPreview()).png);
  console.log(`Saved ${file}`);
}
