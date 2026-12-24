import { cameraAt } from './camera.ts';
import { captionAt, splitCaption } from './captions.ts';
import { LOGO_HEIGHT, LOGO_WIDTH, drawLogo } from '../../assets/brand/logo.ts';
import { CHARACTER_HEIGHT, characterCss, drawCharacter } from '../../assets/characters/index.ts';
import { clamp, ease, lerp, seededRandom } from './motion.ts';
import { SCENES } from './scenes/index.ts';
import type { SceneView, Target } from './scenes/index.ts';
import { el, textBlock } from './svg.ts';
import type { Brand, CameraConfig, Style, TimedBeat, Timeline } from '../types.ts';

export interface StageInput {
  timeline: Timeline;
  style: Style;
  camera: CameraConfig;
  brand: Brand;
}

interface BuiltBeat {
  beat: TimedBeat;
  layer: SVGGElement;
  world: SVGGElement;
  view: SceneView;
  targets: Map<string, Target>;
  phrases: string[];
  /** The whole drawing, which the camera never crops. */
  bounds: { x: number; y: number; width: number; height: number };
}

const POSITIONS = { left: 0.22, center: 0.5, right: 0.78 };
/** Where two characters stand. Neighbouring positions are too close for two figures in a narrow frame. */
const PAIR = [0.25, 0.75];
/** Fraction of the height below which only captions appear. */
const CAPTION_TOP = 0.785;
/** Fraction of the height kept clear between the brand strip and any drawing. */
const BRAND_GAP = 0.01;

interface Transition {
  /** Whether the scene before stays on screen while this one arrives. */
  overlaps: boolean;
  apply(incoming: SVGGElement, outgoing: SVGGElement | undefined, p: number, width: number): void;
}

const TRANSITIONS: Record<string, Transition> = {
  cut: { overlaps: false, apply: () => {} },
  fade: {
    overlaps: true,
    apply(incoming, outgoing, p) {
      const amount = ease('inOutCubic', p);
      incoming.setAttribute('opacity', String(amount));
      outgoing?.setAttribute('opacity', String(1 - amount));
    },
  },
  slide: {
    overlaps: true,
    apply(incoming, outgoing, p, width) {
      const left = (1 - ease('inOutCubic', p)) * width;
      incoming.setAttribute('transform', `translate(${left} 0)`);
      outgoing?.setAttribute('transform', `translate(${left - width} 0)`);
    },
  },
};

const EFFECTS = ['appear', 'highlight', 'pulse'];

/** How far through the move the name leaves the logo's side, and when it has reappeared below. */
const NAME_LEAVES = 0.15;
const NAME_BACK = 0.5;

/** Places the logo and name: 0 is the top left corner, 1 the middle of the frame. */
type PoseBrand = (amount: number) => void;

let state: (StageInput & { beats: BuiltBeat[]; signOff: string[]; placeBrand: PoseBrand; captions: SVGGElement; unit: number }) | undefined;

function buildBrand(input: StageInput, svg: SVGSVGElement, unit: number): PoseBrand {
  const { timeline, style, brand } = input;
  const { width, height } = timeline;
  const group = el('g', {}, svg);
  const logo = el('g', { 'data-brand-logo': '' }, group);
  drawLogo(logo);
  const name = el('text', {
    'data-brand-name': '', 'font-family': style.fontFamily, 'font-weight': 700, 'font-size': 100,
    'text-anchor': 'middle', 'dominant-baseline': 'central', fill: style.palette.textOnDark,
  }, group);
  name.textContent = brand.name;
  // Measured at 100 units and then scaled, so that the width is exact at any size.
  const nameWidth = name.getComputedTextLength();
  name.setAttribute('data-max-width', String(Math.ceil(name.getBBox().width)));

  // The corner: logo and name side by side, inside the strip at the top.
  const margin = Math.min(width, height) * 0.025;
  const cornerLogo = (height * brand.barHeight * 0.73) / LOGO_HEIGHT;
  const cornerName = height * brand.barHeight * 0.5;
  const corner = {
    logo: { x: margin + (LOGO_WIDTH * cornerLogo) / 2, y: height * brand.barHeight * 0.56, scale: cornerLogo },
    name: { x: margin + LOGO_WIDTH * cornerLogo + 18 * unit + (nameWidth * cornerName) / 200, y: height * brand.barHeight * 0.5, size: cornerName },
  };
  // The ending: the logo in the middle, with the name placed below it.
  const endLogo = Math.min((height * brand.outroLogoHeight) / LOGO_HEIGHT, (width * 0.9) / LOGO_WIDTH);
  const endName = Math.min(height * 0.084, (width * 0.8 * 100) / nameWidth);
  const centre = { logo: { x: width / 2, y: height / 2, scale: endLogo }, name: { size: endName } };

  return (amount) => {
    const at = (from: number, to: number) => lerp(from, to, amount);
    const mark = { x: at(corner.logo.x, centre.logo.x), y: at(corner.logo.y, centre.logo.y), scale: at(corner.logo.scale, centre.logo.scale) };
    logo.setAttribute('transform', `translate(${mark.x} ${mark.y}) scale(${mark.scale})`);
    // Going straight from beside the logo to below it would cross it, so the name fades out at its side and back in underneath.
    const beside = amount < NAME_LEAVES;
    const size = beside ? corner.name.size : at(corner.name.size, centre.name.size);
    const half = (nameWidth * size) / 200;
    const x = beside
      ? mark.x + (LOGO_WIDTH * mark.scale) / 2 + 18 * unit + half
      : clamp(mark.x, half + margin, width - half - margin);
    const y = beside ? mark.y : mark.y + (LOGO_HEIGHT * mark.scale) / 2 + height * 0.015 + size * 0.68;
    const opacity = beside ? 1 - amount / NAME_LEAVES : (amount - NAME_LEAVES) / (NAME_BACK - NAME_LEAVES);
    name.setAttribute('transform', `translate(${x} ${y}) scale(${size / 100})`);
    name.setAttribute('opacity', String(clamp(opacity, 0, 1)));
  };
}

function buildBeat(input: StageInput, svg: SVGSVGElement, beat: TimedBeat, unit: number): BuiltBeat {
  const { timeline, style } = input;
  const { width, height } = timeline;
  const { scene, characters, transition, cues, camera } = beat.storyboard;
  const drawing = Object.hasOwn(SCENES, scene.type) ? SCENES[scene.type] : undefined;
  if (!drawing) throw new Error(`No drawing for scene type "${scene.type}"`);
  if (!Object.hasOwn(TRANSITIONS, transition)) throw new Error(`Unknown transition "${transition}"`);
  if (!Object.hasOwn(input.camera.moves, camera.move)) throw new Error(`Unknown camera move "${camera.move}"`);
  for (const cue of cues) if (!EFFECTS.includes(cue.effect)) throw new Error(`Unknown effect "${cue.effect}"`);

  const layer = el('g', { class: 'beat' }, svg);
  const world = el('g', {}, layer);

  // Captions take the bottom of the frame, characters stand above them, and the scene gets the rest.
  const floor = height * 0.775;
  // Characters are the subject of some scenes; next to a diagram they are smaller, to leave it room.
  const featured = scene.type === 'character-scene' || scene.type === 'title-card';
  const characterHeight = characters.length ? Math.min(height * (featured ? 0.27 : 0.19), width * 0.52) : 0;
  const margin = { x: width * 0.08, y: height * 0.08 };
  const bottom = characters.length ? floor - characterHeight - height * 0.02 : floor - height * 0.01;
  const area = { x: margin.x, y: margin.y, width: width - 2 * margin.x, height: bottom - margin.y };
  // Two characters keep their left-to-right order.
  const order = characters.map((c) => c.position).sort((a, b) => POSITIONS[a] - POSITIONS[b]);
  const placeX = (position: keyof typeof POSITIONS) => width * (order.length === 2 ? PAIR[order.indexOf(position)] : POSITIONS[position]);

  const view = drawing(
    { layer: el('g', {}, world), area, unit, style, speakerX: characters[0] && placeX(characters[0].position) },
    scene.content,
  );
  const targets = new Map(view.targets);
  for (const character of characters) {
    const x = placeX(character.position);
    const group = el('g', { 'data-id': character.id }, world);
    const scale = characterHeight / (CHARACTER_HEIGHT + 20);
    drawCharacter(el('g', { transform: `translate(${x} ${floor}) scale(${scale})` }, group), character, style);
    targets.set(character.id, { element: group, x, y: floor - characterHeight / 2 });
  }
  // Measured with everything in its finished position, plus room for glows and pulses.
  view.update({ progress: 1, localMs: beat.durationMs, shown: () => 1, cued: () => false });
  const box = world.getBBox();
  const pad = 20 * unit;
  const left = Math.max(0, box.x - pad);
  const top = Math.max(0, box.y - pad);
  const bounds = { x: left, y: top, width: Math.min(width, box.x + box.width + pad) - left, height: Math.min(height, box.y + box.height + pad) - top };
  return { beat, layer, world, view, targets, bounds, phrases: splitCaption(beat.narration, style.captionMaxChars) };
}

function drawBackground(svg: SVGSVGElement, { timeline, style }: StageInput, unit: number): void {
  const { width, height } = timeline;
  const gradient = el('linearGradient', { id: 'background', x1: 0, y1: 0, x2: 0, y2: 1 }, el('defs', {}, svg));
  el('stop', { offset: 0, 'stop-color': style.palette.backgroundAccent }, gradient);
  el('stop', { offset: 1, 'stop-color': style.palette.background }, gradient);
  el('rect', { width, height, fill: 'url(#background)' }, svg);
  const random = seededRandom(7);
  for (let i = 0; i < 70; i++) {
    el('circle', { cx: random() * width, cy: random() * height, r: (2 + random() * 4) * unit, fill: style.palette.muted, opacity: 0.08 + random() * 0.18 }, svg);
  }
}

async function load(input: StageInput): Promise<void> {
  const { timeline, style } = input;
  await Promise.all([400, 700].map((weight) => document.fonts.load(`${weight} 40px "${style.fontFamily}"`)));
  const sheet = document.createElement('style');
  sheet.textContent = characterCss(style);
  document.head.appendChild(sheet);
  const svg = el('svg', { width: timeline.width, height: timeline.height, viewBox: `0 0 ${timeline.width} ${timeline.height}` }, document.body);
  const unit = Math.min(timeline.width, timeline.height) / 1080;
  drawBackground(svg, input, unit);
  const beats = timeline.beats.map((beat) => buildBeat(input, svg, beat, unit));
  for (const built of beats) built.layer.setAttribute('display', 'none');
  // Added after the scenes, so that it is drawn over them. The captions stay last.
  const placeBrand = buildBrand(input, svg, unit);
  const signOff = timeline.outro ? splitCaption(timeline.outro.caption, style.captionMaxChars) : [];
  state = { ...input, beats, signOff, placeBrand, captions: el('g', {}, svg), unit };
}

function applyCues(built: BuiltBeat, localMs: number, style: Style, unit: number): (id: string) => number {
  const { cues } = built.beat.storyboard;
  const since = (at: number) => localMs - at * built.beat.durationMs;
  const opacity = new Map<string, number>();
  for (const [id, target] of built.targets) {
    let visible = 1;
    let scale = 1;
    let glow = 0;
    for (const cue of cues.filter((c) => c.target === id)) {
      const elapsed = since(cue.at);
      if (cue.effect === 'appear') {
        // A cue near the end is pulled in so the element is fully visible before the beat ends.
        const start = Math.min(cue.at * built.beat.durationMs, built.beat.durationMs - style.motion.appearMs);
        const p = (localMs - start) / style.motion.appearMs;
        visible = ease('outCubic', p);
        scale *= 0.7 + 0.3 * ease('outBack', p);
      } else if (cue.effect === 'pulse' && elapsed > 0 && elapsed < style.motion.pulseMs) {
        scale *= 1 + 0.1 * Math.sin((elapsed / style.motion.pulseMs) * Math.PI);
      } else if (cue.effect === 'highlight' && elapsed > 0) {
        glow = ease('outCubic', elapsed / style.motion.appearMs) * (0.8 + 0.2 * Math.sin((elapsed / style.motion.pulseMs) * Math.PI * 2));
      }
    }
    opacity.set(id, visible);
    target.element.style.opacity = String(visible);
    target.element.style.filter = glow ? `drop-shadow(0 0 ${22 * unit * glow}px ${style.palette.accent})` : '';
    if (scale === 1) target.element.removeAttribute('transform');
    else target.element.setAttribute('transform', `translate(${target.x} ${target.y}) scale(${scale}) translate(${-target.x} ${-target.y})`);
  }
  return (id) => opacity.get(id) ?? 1;
}

/** Shows the phrase being spoken, this long after the voice began. */
function drawCaption(phrases: string[], spokenMs: number, audioMs: number): void {
  const { captions, timeline, style, unit } = state!;
  captions.replaceChildren();
  const text = captionAt(phrases, spokenMs, audioMs);
  if (!text) return;
  const { width, height } = timeline;
  const panel = el('rect', { rx: style.cornerRadius * unit, fill: style.palette.outline, opacity: 0.78 }, captions);
  const y = height * 0.865;
  const box = textBlock(captions, {
    text, x: width / 2, y, maxWidth: width * 0.84, maxHeight: height * 0.13,
    size: style.fontSizes.caption * unit, family: style.fontFamily, color: style.palette.textOnDark, weight: 700,
  });
  const padding = 24 * unit;
  panel.setAttribute('x', String(width / 2 - box.width / 2 - padding));
  panel.setAttribute('y', String(y - box.height / 2 - padding * 0.7));
  panel.setAttribute('width', String(box.width + 2 * padding));
  panel.setAttribute('height', String(box.height + 1.4 * padding));
}

/** Draws one beat as it looks this long after it began. Past its end, it stays finished but keeps moving. */
function drawBeat(built: BuiltBeat, localMs: number): void {
  const { timeline, style, camera, unit } = state!;
  const { beat, layer, world, view, targets } = built;
  const progress = clamp(localMs / beat.durationMs, 0, 1);
  const shown = applyCues(built, localMs, style, unit);
  const cued = (id: string) => beat.storyboard.cues.some((c) => c.target === id && c.effect === 'appear');
  view.update({ progress, localMs, shown, cued });

  const shot = beat.storyboard.camera;
  const focus = shot.target === undefined ? undefined : targets.get(shot.target);
  const ceiling = timeline.height * (state!.brand.barHeight + BRAND_GAP);
  const frame = { width: timeline.width, height: timeline.height, floor: timeline.height * CAPTION_TOP, ceiling };
  const { scale, cx, cy } = cameraAt(camera.moves[shot.move], progress, frame, focus, built.bounds);
  world.setAttribute('transform', `translate(${timeline.width / 2} ${timeline.height / 2}) scale(${scale}) translate(${-cx} ${-cy})`);

  layer.setAttribute('display', 'inline');
  layer.removeAttribute('opacity');
  layer.removeAttribute('transform');
}

/** Draws the frame for one moment. Everything depends only on timeMs. */
function seek(timeMs: number): void {
  if (!state) throw new Error('The stage is not loaded');
  const { timeline, style, beats, placeBrand, signOff } = state;
  const { outro } = timeline;
  const time = clamp(timeMs, 0, timeline.totalMs);
  const index = Math.max(0, beats.findLastIndex((b) => b.beat.startMs <= time));
  const current = beats[index];
  for (const built of beats) built.layer.setAttribute('display', 'none');

  const ending = outro && time >= outro.startMs ? outro : undefined;
  const localMs = time - (ending ?? current.beat).startMs;
  const times = new Map<BuiltBeat, number>();
  if (ending) {
    // The last scene fades away while the logo comes to the centre.
    const amount = ease('inOutCubic', localMs / ending.moveMs);
    if (amount < 1) {
      times.set(current, current.beat.durationMs + localMs);
      drawBeat(current, current.beat.durationMs + localMs);
      current.layer.setAttribute('opacity', String(1 - amount));
    }
    placeBrand(amount);
    drawCaption(signOff, time - ending.voiceStartMs, ending.audioMs);
  } else {
    const transition = TRANSITIONS[current.beat.storyboard.transition];
    const changing = localMs < style.transitionMs;
    const previous = changing && transition.overlaps ? beats[index - 1] : undefined;
    times.set(current, localMs);
    if (previous) times.set(previous, previous.beat.durationMs + localMs);
    for (const [built, since] of times) drawBeat(built, since);
    transition.apply(current.layer, previous?.layer, clamp(localMs / style.transitionMs, 0, 1), timeline.width);
    placeBrand(0);
    drawCaption(current.phrases, time - current.beat.voiceStartMs, current.beat.audioMs);
  }

  // Reading layout creates any new CSS animations before they are positioned.
  document.body.getBoundingClientRect();
  for (const animation of document.getAnimations()) {
    const target = (animation.effect as KeyframeEffect | null)?.target;
    const owner = [...times.keys()].find((b) => target && b.layer.contains(target));
    animation.pause();
    animation.currentTime = owner ? times.get(owner)! : localMs;
  }
}

export const STAGE_TRANSITIONS = Object.keys(TRANSITIONS);
export const STAGE_EFFECTS = EFFECTS;

if (typeof window !== 'undefined') Object.assign(window, { stage: { load, seek } });
