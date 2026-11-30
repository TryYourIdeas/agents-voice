import { afterEach, describe, expect, it } from 'vitest';
import { loadVideoConfig } from './config.ts';
import { sampleTimeline } from './fixtures/sample.ts';
import { CAST, FULL_SCENES } from './fixtures/scenes.ts';
import { openStage } from './render.ts';
import type { Stage } from './render.ts';
import { validateStoryboard } from './storyboard.ts';
import type { Cue, Timeline } from './types.ts';

const config = loadVideoConfig();
const SIZES = [['portrait', { width: 1080, height: 1920, fps: 10 }], ['landscape', { width: 1920, height: 1080, fps: 10 }]] as const;

const stages: Stage[] = [];
afterEach(async () => { await Promise.all(stages.splice(0).map((s) => s.close())); });

function beatOf(scene: (typeof FULL_SCENES)[number], size: (typeof SIZES)[number][1], cast = false, cues: Cue[] = []): Timeline {
  const timeline = sampleTimeline(config, size);
  const beat = { ...timeline.beats[0], durationMs: 6000, audioMs: 5600 };
  beat.storyboard = {
    beatId: 'x', transition: 'cut', camera: { move: 'hold' }, cues, characters: cast ? CAST : [],
    scene: { type: scene.type, content: scene.content },
  };
  return { ...timeline, beats: [beat], totalMs: 6000, frameCount: 60 };
}

async function open(timeline: Timeline): Promise<Stage> {
  const stage = await openStage(timeline, config);
  stages.push(stage);
  return stage;
}

describe('full scenes are valid content', () => {
  it.each(FULL_SCENES.map((s) => [s.type, s] as const))('%s', (_type, scene) => {
    const beats = [{ id: 'x', role: 'explanation', narration: 'n', visualIntent: 'v', audioFile: '', audioMs: 1000 }];
    const board = { beats: [{ beatId: 'x', scene: { type: scene.type, content: scene.content }, camera: { move: 'hold' }, transition: 'cut' }] };
    expect(validateStoryboard(board, beats, config).errors).toEqual([]);
  });
});

describe.each(SIZES)('scene drawings, %s', (_layout, size) => {
  it.each(FULL_SCENES.flatMap((scene, i) => [false, true].map((cast) => [`${scene.type} #${i}${cast ? ' with characters' : ''}`, scene, cast] as const)))(
    '%s keeps its text inside the frame and its boxes, with every element addressable', async (_name, scene, cast) => {
      const timeline = beatOf(scene, size, cast);
      const stage = await open(timeline);
      await stage.frame(5900);
      const result = await stage.page.evaluate(({ width, height }) => ({
        ids: [...document.querySelectorAll('.beat [data-id]')].map((n) => n.getAttribute('data-id')!),
        problems: [...document.querySelectorAll<SVGTextElement>('text')].flatMap((n) => {
          const r = n.getBoundingClientRect();
          if (!r.width) return [];
          if (r.left < -0.5 || r.top < -0.5 || r.right > width + 0.5 || r.bottom > height + 0.5) return [`outside: ${n.textContent}`];
          return n.getBBox().width > Number(n.getAttribute('data-max-width')) + 1 ? [`too wide: ${n.textContent}`] : [];
        }),
      }), size);
      expect(result.problems).toEqual([]);
      expect(result.ids.sort()).toEqual([...scene.ids, ...(cast ? CAST.map((c) => c.id) : [])].sort());
    }, 60000);

  it.each(FULL_SCENES.map((s, i) => [`${s.type} #${i}`, s] as const))('%s keeps moving through the beat', async (_name, scene) => {
    const stage = await open(beatOf(scene, size));
    const frames: Buffer[] = [];
    for (const time of [300, 2600, 4200]) frames.push(await stage.frame(time));
    expect(frames[0].equals(frames[1])).toBe(false);
    expect(frames[1].equals(frames[2])).toBe(false);
    expect((await stage.frame(2600)).equals(frames[1])).toBe(true);
  }, 60000);
});

describe('cues take over from a scene\'s own reveal timing', () => {
  it.each([['chat-window', 'm4'], ['comparison', 'r3']])('%s shows an element as soon as its cue says', async (type, id) => {
    const scene = FULL_SCENES.find((s) => s.type === type)!;
    const opacity = async (cues: Cue[]) => {
      const stage = await open(beatOf(scene, SIZES[0][1], false, cues));
      await stage.frame(900);
      return stage.page.evaluate((target) => {
        let node: Element | null = document.querySelector(`.beat [data-id="${target}"]`)!;
        // Effective opacity: the element's own, times that of what it contains.
        let value = Number(getComputedStyle(node).opacity);
        const inner = node.firstElementChild!;
        value *= Number(inner.getAttribute('opacity') ?? 1);
        return value;
      }, id);
    };
    expect(await opacity([])).toBeLessThan(0.05);
    expect(await opacity([{ at: 0.02, target: id, effect: 'appear' }])).toBeGreaterThan(0.95);
  }, 60000);
});

describe.each(SIZES)('shield and attacks, %s', (layout, size) => {
  it.each(['blocked', 'breached'])('%s attacks come to rest clearly on one side of the shield', async (outcome) => {
    const scene = FULL_SCENES.find((s) => s.type === 'shield-attack' && s.content.outcome === outcome)!;
    const stage = await open(beatOf(scene, size));
    await stage.frame(5900);
    const sides = await stage.page.evaluate((vertical) => {
      const shield = document.querySelector('[data-shield]')!.getBoundingClientRect();
      return [...document.querySelectorAll('.beat [data-id]')].map((node) => {
        const r = node.getBoundingClientRect();
        if (vertical ? r.bottom < shield.top : r.right < shield.left) return 'before';
        if (vertical ? r.top > shield.bottom : r.left > shield.right) return 'past';
        return 'crossing';
      });
    }, layout === 'portrait');
    expect(sides).toEqual(Array(3).fill(outcome === 'blocked' ? 'before' : 'past'));
  }, 60000);
});

describe.each(SIZES)('diagrams with characters, %s', (_layout, size) => {
  it('keep most of the room for the diagram', async () => {
    const scene = FULL_SCENES.find((s) => s.type === 'document-pipeline')!;
    const stage = await open(beatOf(scene, size, true));
    await stage.frame(5900);
    const tallest = await stage.page.evaluate(() => Math.max(...[...document.querySelectorAll('.beat [data-id="bot"], .beat [data-id="ana"]')].map((n) => n.getBoundingClientRect().height)));
    expect(tallest).toBeLessThan(size.height * 0.21);
  }, 60000);
});

describe('two characters in a vertical video', () => {
  const size = SIZES[0][1];
  const pairs = [['left', 'center'], ['center', 'right'], ['right', 'left'], ['center', 'left']] as const;
  const actions = [['point', 'react'], ['talk', 'think'], ['react', 'point']] as const;

  it.each(pairs)('stand apart and inside the frame when placed %s and %s', async (first, second) => {
    const scene = { type: 'character-scene', content: { bubble: 'What does the agent do with it?', bubbleType: 'say' }, ids: [] as string[] };
    for (const [one, two] of actions) {
      const timeline = beatOf(scene, size);
      timeline.beats[0].storyboard.characters = [
        { id: 'ana', kind: 'person', action: one, position: first },
        { id: 'bot', kind: 'ai', action: two, position: second },
      ];
      const stage = await open(timeline);
      for (const time of [900, 2200, 3700, 5900]) {
        await stage.frame(time);
        const [a, b] = await stage.page.evaluate(() => ['ana', 'bot'].map((id) => {
          const r = document.querySelector(`.beat [data-id="${id}"]`)!.getBoundingClientRect();
          return { left: r.left, right: r.right };
        }));
        const [near, far] = a.left < b.left ? [a, b] : [b, a];
        const at = `${one}/${two} at ${time}ms`;
        expect(far.left - near.right, `gap, ${at}`).toBeGreaterThan(0);
        expect(near.left, at).toBeGreaterThanOrEqual(0);
        expect(far.right, at).toBeLessThanOrEqual(size.width);
        // The one placed further left stays on the left.
        const order = ['left', 'center', 'right'];
        expect(a.left < b.left, at).toBe(order.indexOf(first) < order.indexOf(second));
      }
      await Promise.all(stages.splice(0).map((s) => s.close()));
    }
  }, 120000);
});
