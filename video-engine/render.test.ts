import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadVideoConfig } from './config.ts';
import { sampleTimeline } from './fixtures/sample.ts';
import { openStage, renderVideo } from './render.ts';
import type { Stage } from './render.ts';
import type { StoryboardBeat, Timeline } from './types.ts';

const config = loadVideoConfig();
const SIZE = { width: 270, height: 480, fps: 10 };
const WIDE = { width: 480, height: 270, fps: 10 };

const stages: Stage[] = [];
const open = async (timeline: Timeline) => {
  const stage = await openStage(timeline, config);
  stages.push(stage);
  return stage;
};
afterEach(async () => { await Promise.all(stages.splice(0).map((s) => s.close())); });

/** A timeline with one long beat showing the given storyboard parts, with a still camera. */
function single(storyboard: Partial<StoryboardBeat>, size = SIZE, narration = 'A short line.'): Timeline {
  const timeline = sampleTimeline(config, size);
  const beat = timeline.beats[0];
  beat.narration = narration;
  beat.storyboard = { ...beat.storyboard, camera: { move: 'hold' }, transition: 'cut', cues: [], characters: [], ...storyboard };
  return { ...timeline, beats: [beat], totalMs: beat.durationMs, frameCount: Math.ceil((beat.durationMs * size.fps) / 1000) };
}

const long = (n: number) => 'W'.repeat(n);
const MAXIMUM: [string, Partial<StoryboardBeat>][] = [
  ['title-card', { scene: { type: 'title-card', content: { title: 'Understanding adversarial prompting', subtitle: long(60) } } }],
  ['title-card with long words', { scene: { type: 'title-card', content: { title: long(40) } } }],
  ['flow-diagram', {
    scene: { type: 'flow-diagram', content: {
      nodes: ['person', 'robot', 'webpage', 'database', 'email'].map((icon, i) => ({ id: `n${i + 1}`, label: long(18), icon })),
      links: [[1, 2], [2, 3], [3, 4], [4, 5], [5, 1], [1, 3]].map(([a, b]) => ({ from: `n${a}`, to: `n${b}`, label: long(14) })),
    } },
    characters: [{ id: 'a', kind: 'ai', action: 'talk', position: 'left' }, { id: 'p', kind: 'person', action: 'react', position: 'right' }],
  }],
  ['character-scene', {
    scene: { type: 'character-scene', content: { bubble: long(60), bubbleType: 'say' } },
    characters: [{ id: 'a', kind: 'person', action: 'talk', position: 'right' }, { id: 'b', kind: 'ai', action: 'point', position: 'left' }],
  }],
];

describe('stage', () => {
  it('draws the same frame for the same time, in any order and in a new stage', async () => {
    const timeline = sampleTimeline(config, SIZE);
    const first = await open(timeline);
    const times = [900, 2600, 4700];
    const frames: Buffer[] = [];
    for (const t of times) frames.push(await first.frame(t));
    await first.frame(100);
    const second = await open(timeline);
    for (const i of [2, 0, 1]) {
      expect((await first.frame(times[i])).equals(frames[i]), `same stage at ${times[i]}`).toBe(true);
      expect((await second.frame(times[i])).equals(frames[i]), `new stage at ${times[i]}`).toBe(true);
    }
  }, 60000);

  it('animates within a beat', async () => {
    const timeline = sampleTimeline(config, SIZE);
    const stage = await open(timeline);
    for (const beat of timeline.beats) {
      const start = await stage.frame(beat.startMs + 100);
      const middle = await stage.frame(beat.startMs + beat.durationMs / 2);
      expect(start.equals(middle), beat.storyboard.beatId).toBe(false);
    }
  }, 60000);

  it('hides a cued element until its cue', async () => {
    const stage = await open(sampleTimeline(config, SIZE));
    const opacity = () => stage.page.evaluate(() => Number(getComputedStyle(document.querySelector('.beat:not([display="none"]) [data-id="eva"]')!).opacity));
    await stage.frame(100);
    expect(await opacity()).toBe(0);
    await stage.frame(1550);
    expect(await opacity()).toBe(1);
  }, 60000);

  it('shows markup in model text as literal text', async () => {
    const attack = '<img src=x onerror="fetch(\'http://x\')">';
    const timeline = single({ scene: { type: 'title-card', content: { title: attack } } }, SIZE, attack);
    const stage = await open(timeline);
    const requests: string[] = [];
    stage.page.on('request', (r) => requests.push(r.url()));
    await stage.frame(700);
    const result = await stage.page.evaluate(() => ({
      text: [...document.querySelectorAll('.beat text')].map((n) => n.textContent).join(''),
      images: document.querySelectorAll('img, image').length,
    }));
    expect(result.text.replace(/\s/g, '')).toContain(attack.replace(/\s/g, ''));
    expect(result.images).toBe(0);
    expect(requests).toEqual([]);
  }, 60000);

  describe.each([['portrait', SIZE], ['landscape', WIDE]])('%s layout', (_name, size) => {
    it.each(MAXIMUM)('keeps maximum %s text inside the frame and its box', async (_scene, parts) => {
      const timeline = single(parts, size, `${long(30)} and then a long caption that keeps going on and on.`);
      const stage = await open(timeline);
      await stage.frame(timeline.totalMs - 200);
      const problems = await stage.page.evaluate(({ width, height }) =>
        [...document.querySelectorAll<SVGTextElement>('text')].filter((n) => n.getBoundingClientRect().width > 0).flatMap((n) => {
          const r = n.getBoundingClientRect();
          const found: string[] = [];
          if (r.left < -0.5 || r.top < -0.5 || r.right > width + 0.5 || r.bottom > height + 0.5) found.push(`outside: ${n.textContent}`);
          const limit = Number(n.getAttribute('data-max-width'));
          if (limit && n.getBBox().width > limit + 1) found.push(`too wide: ${n.textContent}`);
          return found;
        }), size);
      expect(problems).toEqual([]);
    }, 60000);
  });

  it.each([['portrait', SIZE], ['landscape', WIDE]])('keeps every label on screen during every camera move (%s)', async (_name, size) => {
    const outside: string[] = [];
    for (const move of Object.keys(config.camera.moves)) {
      const base = sampleTimeline(config, size).beats[1].storyboard;
      const timeline = single({ scene: base.scene, camera: { move, target: 'page' } }, size);
      const stage = await open(timeline);
      for (const p of [0.05, 0.5, 0.98]) {
        await stage.frame(timeline.totalMs * p);
        outside.push(...await stage.page.evaluate(({ width, height, label }) =>
          [...document.querySelectorAll('.beat [data-id]')].filter((n) => {
            const r = n.getBoundingClientRect();
            return r.left < -0.5 || r.top < -0.5 || r.right > width + 0.5 || r.bottom > height + 0.5;
          }).map((n) => `${label}: ${n.getAttribute('data-id')}`), { ...size, label: `${move} at ${p}` }));
      }
    }
    expect(outside).toEqual([]);
  }, 90000);

  it.each([['portrait', { width: 1080, height: 1920, fps: 10 }], ['landscape', { width: 1920, height: 1080, fps: 10 }]])('keeps link labels off the boxes (%s)', async (_name, size) => {
    const timeline = single({ scene: sampleTimeline(config, size).beats[1].storyboard.scene }, size);
    const stage = await open(timeline);
    await stage.frame(timeline.totalMs - 100);
    const overlaps = await stage.page.evaluate(() => {
      const boxes = [...document.querySelectorAll('.beat:not([display="none"]) [data-id]')].map((n) => n.getBoundingClientRect());
      return [...document.querySelectorAll('.beat text')].filter((n) => !n.closest('[data-id]') && boxes.some((b) => {
        const r = n.getBoundingClientRect();
        return r.left < b.right + 8 && r.right > b.left - 8 && r.top < b.bottom + 8 && r.bottom > b.top - 8;
      })).map((n) => n.textContent);
    });
    expect(overlaps).toEqual([]);
  }, 60000);

  it.each([['portrait', { width: 1080, height: 1920, fps: 10 }], ['landscape', { width: 1920, height: 1080, fps: 10 }]])(
    'draws each workflow part as a picture with its name underneath (%s)', async (_name, size) => {
      const timeline = single({ scene: sampleTimeline(config, size).beats[1].storyboard.scene }, size);
      const stage = await open(timeline);
      await stage.frame(timeline.totalMs - 100);
      const nodes = await stage.page.evaluate(() => [...document.querySelectorAll('.beat [data-id]')].map((node) => {
        const picture = node.querySelector('[data-icon]')!.getBoundingClientRect();
        const name = node.querySelector(':scope > text')!.getBoundingClientRect();
        return { icon: node.querySelector('[data-icon]')!.getAttribute('data-icon'), height: picture.height, gap: name.top - picture.bottom };
      }));
      expect(nodes.map((n) => n.icon)).toEqual(['person', 'robot', 'webpage']);
      for (const node of nodes) {
        // Large enough to read as a person or a robot, not a bullet point.
        expect(node.height, node.icon!).toBeGreaterThan(Math.min(size.width, size.height) * 0.13);
        expect(node.gap, node.icon!).toBeGreaterThan(-4);
      }
    }, 60000);

  it.each(['top', 'bottom'])('never puts a part behind the captions when the camera follows the %s of a tall diagram', async (end) => {
    const size = { width: 1080, height: 1920, fps: 10 };
    const nodes = ['email', 'document', 'person', 'database'].map((icon, i) => ({ id: `n${i}`, label: `Part ${i}`, icon }));
    const links = [{ from: 'n0', to: 'n1' }, { from: 'n1', to: 'n2' }, { from: 'n1', to: 'n3' }];
    const timeline = single({ scene: { type: 'flow-diagram', content: { nodes, links } }, camera: { move: 'follow', target: end === 'top' ? 'n0' : 'n3' } },
      size, 'A caption long enough to need two lines in the caption area below.');
    const stage = await open(timeline);
    for (const p of [0.1, 0.5, 0.98]) {
      await stage.frame(timeline.totalMs * p);
      const { lowest, captionTop } = await stage.page.evaluate(() => ({
        lowest: Math.max(...[...document.querySelectorAll('.beat [data-id]')].map((n) => n.getBoundingClientRect().bottom)),
        captionTop: Math.min(...[...document.querySelectorAll('svg > g:last-child rect')].map((n) => n.getBoundingClientRect().top)),
      }));
      expect(lowest, `at ${p}`).toBeLessThanOrEqual(captionTop);
    }
  }, 60000);

  it('draws a malicious email in red, so that it stands out from a normal one', async () => {
    const nodes = [{ id: 'good', label: 'Email', icon: 'email' }, { id: 'bad', label: 'Evil email', icon: 'malicious-email' }];
    const stage = await open(single({ scene: { type: 'flow-diagram', content: { nodes, links: [{ from: 'good', to: 'bad' }] } } }));
    await stage.frame(500);
    const envelopes = await stage.page.evaluate(() => ['good', 'bad'].map((id) => document.querySelector(`.beat [data-id="${id}"] [data-icon] rect`)!.getAttribute('fill')));
    expect(envelopes).toEqual([config.style.palette.surface, config.style.palette.bad]);
  }, 60000);

  it('stops arrows short of the figures', async () => {
    const timeline = single({ scene: sampleTimeline(config, SIZE).beats[1].storyboard.scene }, { width: 1080, height: 1920, fps: 10 });
    Object.assign(timeline, { width: 1080, height: 1920 });
    const stage = await open(timeline);
    await stage.frame(timeline.totalMs - 100);
    const touching = await stage.page.evaluate(() => {
      const nodes = [...document.querySelectorAll('.beat [data-id]')].map((n) => ({ id: n.getAttribute('data-id'), r: n.getBoundingClientRect() }));
      return [...document.querySelectorAll('[data-arrow]')].flatMap((arrow) => {
        const a = arrow.getBoundingClientRect();
        return nodes.filter(({ r }) => a.left < r.right + 6 && a.right > r.left - 6 && a.top < r.bottom + 6 && a.bottom > r.top - 6).map((n) => n.id);
      });
    });
    expect(await stage.page.evaluate(() => document.querySelectorAll('[data-arrow]').length)).toBe(3);
    expect(touching).toEqual([]);
  }, 60000);

  it('outlines link labels in the background colour, so that lines do not strike through them', async () => {
    const stage = await open(single({ scene: sampleTimeline(config, SIZE).beats[1].storyboard.scene }));
    await stage.frame(500);
    const styles = await stage.page.evaluate(() => [...document.querySelectorAll('.beat text')].filter((n) => !n.closest('[data-id]'))
      .map((n) => `${getComputedStyle(n).paintOrder.split(' ')[0]} ${n.getAttribute('stroke')}`));
    expect(styles.length).toBeGreaterThan(0);
    for (const style of styles) expect(style).toBe(`stroke ${config.style.palette.background}`);
  }, 60000);

  it('rejects a drawing it does not have', async () => {
    await expect(openStage(single({ scene: { type: 'pie-chart', content: {} } }), config)).rejects.toThrow(/pie-chart/);
  }, 60000);
});

describe('changing scenes', () => {
  const timeline = sampleTimeline(config, SIZE);
  const [, slid, faded] = timeline.beats;
  const length = config.style.transitionMs;

  /** What is on screen of each beat: whether it is drawn, how strongly, where, and with which camera. */
  const layers = (stage: Stage) => stage.page.evaluate(() => [...document.querySelectorAll('.beat')].map((n) => ({
    drawn: n.getAttribute('display') !== 'none',
    opacity: Number(n.getAttribute('opacity') ?? 1),
    x: Number(/translate\(([-0-9.e]+)/.exec(n.getAttribute('transform') ?? '')?.[1] ?? 0),
    camera: n.firstElementChild!.getAttribute('transform'),
  })));

  it('fades the new scene in over the old one, so the screen is never empty', async () => {
    const stage = await open(timeline);
    await stage.frame(faded.startMs - 1);
    const before = (await layers(stage))[1];

    await stage.frame(faded.startMs + 1);
    const start = await layers(stage);
    expect(start.map((l) => l.drawn)).toEqual([false, true, true]);
    expect(start[1].opacity).toBeGreaterThan(0.95);
    expect(start[2].opacity).toBeLessThan(0.05);
    // The old scene carries on from where it was, without the camera jumping.
    expect(start[1].camera).toBe(before.camera);

    await stage.frame(faded.startMs + length / 2);
    const [, leaving, arriving] = await layers(stage);
    expect(leaving.opacity + arriving.opacity).toBeCloseTo(1, 2);
    expect(arriving.opacity).toBeGreaterThan(0.3);
    expect(arriving.opacity).toBeLessThan(0.7);

    await stage.frame(faded.startMs + length + 10);
    const done = await layers(stage);
    expect(done.map((l) => l.drawn)).toEqual([false, false, true]);
    expect(done[2].opacity).toBe(1);
  }, 60000);

  it('slides the old scene out as the new one slides in', async () => {
    const stage = await open(timeline);
    await stage.frame(slid.startMs + length / 2);
    const [leaving, arriving] = await layers(stage);
    expect([leaving.drawn, arriving.drawn]).toEqual([true, true]);
    expect(leaving.x).toBeLessThan(0);
    expect(arriving.x - leaving.x).toBeCloseTo(SIZE.width, 3);

    await stage.frame(slid.startMs + length + 10);
    const done = await layers(stage);
    expect(done.map((l) => l.drawn)).toEqual([false, true, false]);
    expect(done[1].x).toBe(0);
  }, 60000);

  it('drops the old scene at once on a cut', async () => {
    const cut = structuredClone(timeline);
    cut.beats[2].storyboard.transition = 'cut';
    const stage = await open(cut);
    await stage.frame(faded.startMs + 1);
    expect((await layers(stage)).map((l) => l.drawn)).toEqual([false, false, true]);
  }, 60000);

  it('draws the same frame in the middle of a change, whatever was drawn before', async () => {
    const stage = await open(timeline);
    const middle = await stage.frame(faded.startMs + length / 2);
    await stage.frame(timeline.totalMs - 100);
    await stage.frame(100);
    expect((await stage.frame(faded.startMs + length / 2)).equals(middle)).toBe(true);
  }, 60000);
});

describe('renderVideo', () => {
  it('writes an H.264 file with every frame', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'render-'));
    const file = path.join(dir, 'silent.mp4');
    const timeline = single({ scene: { type: 'title-card', content: { title: 'Hi' } } });
    const progress: number[] = [];
    await renderVideo(timeline, config, file, (done) => progress.push(done));
    const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-show_streams', '-of', 'json', file]).toString());
    expect(probe.streams).toHaveLength(1);
    expect(probe.streams[0]).toMatchObject({ codec_name: 'h264', pix_fmt: 'yuv420p', width: 270, height: 480, r_frame_rate: '10/1', nb_read_frames: String(timeline.frameCount) });
    expect(progress.at(-1)).toBe(timeline.frameCount);
    expect(fs.readdirSync(dir)).toEqual(['silent.mp4']);
  }, 90000);

  it('leaves nothing behind when drawing fails partway', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'render-'));
    const timeline = sampleTimeline(config, SIZE);
    await expect(renderVideo(timeline, config, path.join(dir, 'silent.mp4'), (done) => {
      if (done === 3) throw new Error('interrupted');
    })).rejects.toThrow('interrupted');
    expect(fs.readdirSync(dir)).toEqual([]);
  }, 90000);

  it('leaves nothing behind when a scene is unknown', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'render-'));
    await expect(renderVideo(single({ scene: { type: 'pie-chart', content: {} } }), config, path.join(dir, 's.mp4'))).rejects.toThrow(/pie-chart/);
    expect(fs.readdirSync(dir)).toEqual([]);
  }, 90000);
});
