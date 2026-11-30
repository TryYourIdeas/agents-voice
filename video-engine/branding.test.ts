import { afterEach, describe, expect, it } from 'vitest';
import { loadVideoConfig } from './config.ts';
import { sampleTimeline } from './fixtures/sample.ts';
import { openStage } from './render.ts';
import type { Stage } from './render.ts';
import { buildTimeline } from './timeline.ts';
import type { Timeline } from './types.ts';

const config = loadVideoConfig();
const SIZES = [['portrait', { width: 1080, height: 1920, fps: 10 }], ['landscape', { width: 1920, height: 1080, fps: 10 }]] as const;
const SIGN_OFF = { audioFile: '', audioMs: 2600, ...config.brand.outro };

const stages: Stage[] = [];
afterEach(async () => { await Promise.all(stages.splice(0).map((s) => s.close())); });
const open = async (timeline: Timeline) => {
  const stage = await openStage(timeline, config);
  stages.push(stage);
  return stage;
};

function withSignOff(size: (typeof SIZES)[number][1]): Timeline {
  const plain = sampleTimeline(config, size);
  const beats = plain.beats.map((b) => ({ id: b.storyboard.beatId, role: 'hook', narration: b.narration, visualIntent: '', audioFile: '', audioMs: b.audioMs }));
  return buildTimeline(beats, { beats: plain.beats.map((b) => b.storyboard) }, size, config.style, SIGN_OFF);
}

/** Where the logo, its name, the scenes and the captions are on screen. */
const look = (stage: Stage) => stage.page.evaluate(() => {
  const rect = (n: Element) => { const r = n.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; };
  const name = document.querySelector('[data-brand-name]')!;
  const shown = [...document.querySelectorAll('.beat')].filter((n) => n.getAttribute('display') !== 'none');
  const caption = document.querySelector('svg > g:last-child rect');
  /** The box around the logo's outline itself: boxes of turned pieces would be larger than the shape. */
  const outline = () => {
    const points = [...document.querySelectorAll<SVGPathElement>('[data-brand-logo] path')].flatMap((path) => {
      const matrix = path.getScreenCTM()!;
      return Array.from({ length: 120 }, (_, i) => path.getPointAtLength((path.getTotalLength() * i) / 120).matrixTransform(matrix));
    });
    const [left, right] = [Math.min(...points.map((p) => p.x)), Math.max(...points.map((p) => p.x))];
    const [top, bottom] = [Math.min(...points.map((p) => p.y)), Math.max(...points.map((p) => p.y))];
    return { left, right, top, bottom, width: right - left, height: bottom - top };
  };
  return {
    logo: outline(),
    name: rect(name),
    text: name.textContent,
    nameOpacity: Number(name.getAttribute('opacity') ?? 1),
    pieces: document.querySelectorAll('[data-brand-logo] path').length,
    scenes: shown.map((n) => Number(n.getAttribute('opacity') ?? 1)),
    parts: shown.flatMap((n) => [...n.querySelectorAll('[data-id], text')].map(rect)).filter((r) => r.width > 0),
    caption: caption ? { ...rect(caption), text: caption.parentElement!.textContent! } : undefined,
  };
});

describe.each(SIZES)('the TryYourIdeas brand, %s', (_layout, size) => {
  const { width, height } = size;

  it('stays in the top 5% on the left of every scene, with nothing underneath it', async () => {
    const timeline = withSignOff(size);
    const stage = await open(timeline);
    let first: Awaited<ReturnType<typeof look>> | undefined;
    for (const beat of timeline.beats) {
      for (const p of [0.02, 0.5, 0.98]) {
        await stage.frame(beat.startMs + beat.durationMs * p);
        const seen = await look(stage);
        const at = `${beat.storyboard.beatId} at ${p}`;
        expect(seen.text).toBe('TryYourIdeas');
        expect(seen.pieces).toBe(6);
        expect(seen.logo.left, at).toBeGreaterThanOrEqual(0);
        expect(seen.logo.left, at).toBeLessThan(width * 0.05);
        expect(seen.name.left, at).toBeGreaterThan(seen.logo.right);
        expect(seen.name.right, at).toBeLessThan(width * 0.6);
        for (const part of [seen.logo, seen.name]) {
          expect(part.top, at).toBeGreaterThanOrEqual(0);
          expect(part.bottom, at).toBeLessThanOrEqual(height * 0.05 + 0.5);
        }
        // The mark fills most of the strip, so that it can be read.
        expect(seen.logo.height, at).toBeGreaterThan(height * 0.032);
        for (const part of seen.parts) expect(part.top, `a drawing under the brand, ${at}`).toBeGreaterThanOrEqual(height * 0.05);
        first ??= seen;
        expect(seen.logo, `the brand does not move, ${at}`).toEqual(first.logo);
      }
    }
  }, 120000);

  it('stays clear of the strip during every camera move', async () => {
    const nodes = ['person', 'robot', 'email', 'database'].map((icon, i) => ({ id: `n${i}`, label: `Part ${i}`, icon }));
    const links = [{ from: 'n0', to: 'n1' }, { from: 'n1', to: 'n2' }, { from: 'n2', to: 'n3' }];
    for (const move of Object.keys(config.camera.moves)) {
      const timeline = withSignOff(size);
      timeline.beats[0].storyboard = { beatId: 'x', transition: 'cut', cues: [], characters: [], camera: { move, target: 'n0' }, scene: { type: 'flow-diagram', content: { nodes, links } } };
      const stage = await open(timeline);
      for (const p of [0.05, 0.5, 0.98]) {
        await stage.frame(timeline.beats[0].durationMs * p);
        const top = Math.min(...(await look(stage)).parts.map((r) => r.top));
        expect(top, `${move} at ${p}`).toBeGreaterThanOrEqual(height * 0.05);
      }
      await Promise.all(stages.splice(0).map((s) => s.close()));
    }
  }, 180000);

  it('moves to the centre at the end, a third of the screen high, with the name below', async () => {
    const timeline = withSignOff(size);
    const { outro, totalMs } = timeline;
    const stage = await open(timeline);
    await stage.frame(outro!.startMs - 100);
    const before = await look(stage);

    await stage.frame(outro!.startMs + outro!.moveMs / 2);
    const middle = await look(stage);
    expect(middle.logo.height).toBeGreaterThan(before.logo.height * 2);
    expect(middle.logo.height).toBeLessThan(height / 3);
    // The last scene fades away as the logo comes forward.
    expect(middle.scenes).toHaveLength(1);
    expect(middle.scenes[0]).toBeGreaterThan(0);
    expect(middle.scenes[0]).toBeLessThan(1);

    const final = await stage.frame(totalMs - 100);
    const end = await look(stage);
    expect(end.scenes).toEqual([]);
    expect(end.logo.height / (height / 3)).toBeGreaterThan(0.97);
    expect(end.logo.height / (height / 3)).toBeLessThan(1.03);
    expect(Math.abs((end.logo.left + end.logo.right) / 2 - width / 2)).toBeLessThan(2);
    expect(Math.abs((end.logo.top + end.logo.bottom) / 2 - height / 2)).toBeLessThan(2);
    expect(end.text).toBe('TryYourIdeas');
    expect(end.name.top).toBeGreaterThan(end.logo.bottom);
    expect(Math.abs((end.name.left + end.name.right) / 2 - width / 2)).toBeLessThan(2);
    expect(end.name.width).toBeGreaterThan(width * 0.3);
    for (const part of [end.logo, end.name]) {
      expect(part.left).toBeGreaterThanOrEqual(0);
      expect(part.right).toBeLessThanOrEqual(width);
    }
    expect(end.caption!.top).toBeGreaterThan(end.name.bottom);

    await stage.frame(100);
    expect((await stage.frame(totalMs - 100)).equals(final)).toBe(true);
  }, 120000);

  it('never puts the name across the logo while they move', async () => {
    const timeline = withSignOff(size);
    const { startMs, moveMs } = timeline.outro!;
    const stage = await open(timeline);
    for (let step = 0; step <= 24; step++) {
      await stage.frame(startMs + (moveMs * step) / 24);
      const { logo, name, nameOpacity } = await look(stage);
      if (nameOpacity < 0.02) continue;
      const apart = name.left >= logo.right || name.right <= logo.left || name.top >= logo.bottom || name.bottom <= logo.top;
      expect(apart, `step ${step} of 24`).toBe(true);
      expect(name.left, `step ${step}`).toBeGreaterThanOrEqual(0);
      expect(name.right, `step ${step}`).toBeLessThanOrEqual(width);
    }
  }, 60000);

  it('captions the spoken sign-off', async () => {
    const timeline = withSignOff(size);
    const stage = await open(timeline);
    const heard: string[] = [];
    for (let t = timeline.outro!.voiceStartMs; t < timeline.outro!.voiceStartMs + SIGN_OFF.audioMs; t += 200) {
      await stage.frame(t);
      const text = (await look(stage)).caption?.text;
      if (text && heard.at(-1) !== text) heard.push(text);
    }
    expect(heard.join(' ').replace(/\s/g, '')).toBe('Follow TryYourIdeas.com for more tips on AI.'.replace(/\s/g, ''));
  }, 60000);
});
