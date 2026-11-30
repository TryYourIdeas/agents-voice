import { el } from './svg.ts';
import type { CharacterSpec, Style } from '../types.ts';

/** Characters are drawn in a box 200 wide and 400 tall, with the feet at (0, 0). */
export const CHARACTER_HEIGHT = 400;

const METAL = { light: '#d5dde9', arm: '#9fb0c8', dark: '#4a5670', screen: '#152238' };

type Draw = (parent: Element, style: Style, tilt: number) => { head: SVGGElement; torso: SVGGElement };

const stroke = (style: Style, width = 6) => ({ stroke: style.palette.outline, 'stroke-width': width, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' });

/** An arm is a thick outlined line ending in a hand; the angle path decides the gesture. */
function arm(parent: Element, d: string, hand: [number, number], sleeve: string, skin: string, style: Style): void {
  el('path', { d, fill: 'none', stroke: style.palette.outline, 'stroke-width': 34, 'stroke-linecap': 'round' }, parent);
  el('path', { d, fill: 'none', stroke: sleeve, 'stroke-width': 22, 'stroke-linecap': 'round' }, parent);
  el('circle', { cx: hand[0], cy: hand[1], r: 17, fill: skin, ...stroke(style, 5) }, parent);
}

const KINDS: Record<string, { sleeve: (s: Style) => string; skin: (s: Style) => string; legs: (s: Style) => string; draw: Draw }> = {
  person: {
    sleeve: (s) => s.palette.person,
    skin: (s) => s.palette.skin,
    legs: (s) => s.palette.ink,
    draw(parent, style) {
      const torso = el('g', {}, parent);
      el('path', { d: 'M -62 -110 L -56 -218 Q -52 -250 0 -250 Q 52 -250 56 -218 L 62 -110 Z', fill: style.palette.person, ...stroke(style) }, torso);
      const head = el('g', {}, parent);
      el('circle', { cx: 0, cy: -310, r: 62, fill: style.palette.skin, ...stroke(style) }, head);
      el('path', { d: 'M -64 -312 Q -72 -388 4 -382 Q 72 -378 64 -308 Q 40 -352 -6 -346 Q -44 -342 -64 -312 Z', fill: '#4a2f23', ...stroke(style, 5) }, head);
      return { head, torso };
    },
  },
  // The AI agent: a robot, so that it can never be mistaken for a person.
  ai: {
    sleeve: () => METAL.arm,
    skin: () => METAL.light,
    legs: () => METAL.dark,
    draw(parent, style) {
      const torso = el('g', {}, parent);
      el('rect', { x: -60, y: -234, width: 120, height: 126, rx: 28, fill: METAL.light, ...stroke(style) }, torso);
      el('rect', { x: -30, y: -204, width: 60, height: 46, rx: 12, fill: METAL.screen, ...stroke(style, 4) }, torso);
      el('circle', { cx: 0, cy: -181, r: 11, fill: style.palette.ai, class: 'glow' }, torso);
      el('rect', { x: -18, y: -250, width: 36, height: 20, fill: METAL.dark, ...stroke(style, 4) }, torso);
      const head = el('g', {}, parent);
      el('path', { d: 'M 0 -372 L 0 -398', ...stroke(style, 7) }, head);
      el('circle', { cx: 0, cy: -406, r: 13, fill: style.palette.ai, ...stroke(style, 4), class: 'glow' }, head);
      for (const x of [-84, 66]) el('rect', { x, y: -336, width: 18, height: 46, rx: 7, fill: METAL.arm, ...stroke(style, 5) }, head);
      el('rect', { x: -70, y: -374, width: 140, height: 126, rx: 38, fill: METAL.light, ...stroke(style) }, head);
      el('rect', { x: -54, y: -354, width: 108, height: 88, rx: 26, fill: METAL.screen, ...stroke(style, 4) }, head);
      return { head, torso };
    },
  },
};

export const CHARACTER_KINDS = Object.keys(KINDS);

/** Lights on the robot's screen: eyes and mouth change shape with the action. */
function robotFace(head: Element, action: string, style: Style): void {
  const light = style.palette.ai;
  const line = { fill: 'none', stroke: light, 'stroke-width': 7, 'stroke-linecap': 'round' };
  const eyes = el('g', { class: 'blink' }, head);
  for (const x of [-23, 23]) {
    const raised = action === 'think' && x > 0 ? -7 : 0;
    el('circle', { cx: x, cy: -322 + raised, r: action === 'react' ? 15 : 11, fill: light }, eyes);
  }
  if (action === 'talk') el('rect', { x: -22, y: -297, width: 44, height: 15, rx: 7, fill: light, class: 'mouth' }, head);
  else if (action === 'react') el('circle', { cx: 0, cy: -290, r: 11, ...line }, head);
  else if (action === 'think') el('path', { d: 'M -18 -290 L 18 -290', ...line }, head);
  else el('path', { d: 'M -20 -297 Q 0 -278 20 -297', ...line }, head);
}

function face(head: Element, kind: string, action: string, style: Style): void {
  if (kind === 'ai') return robotFace(head, action, style);
  const eyeColor = style.palette.ink;
  const eyes = el('g', { class: 'blink' }, head);
  const radius = action === 'react' ? 11 : 7.5;
  for (const x of [-21, 21]) {
    el('circle', { cx: x, cy: -312, r: radius, fill: eyeColor }, eyes);
    el('circle', { cx: x + 2.5, cy: -315, r: 2.5, fill: '#ffffff' }, eyes);
    const lift = action === 'react' ? -16 : action === 'think' && x > 0 ? -12 : 0;
    el('path', { d: `M ${x - 12} ${-330 + lift} Q ${x} ${-336 + lift} ${x + 12} ${-330 + lift}`, fill: 'none', ...stroke(style, 5) }, head);
  }
  if (action === 'talk') el('ellipse', { cx: 0, cy: -280, rx: 15, ry: 10, fill: '#7a2e2e', class: 'mouth' }, head);
  else if (action === 'react') el('ellipse', { cx: 0, cy: -279, rx: 12, ry: 15, fill: '#7a2e2e' }, head);
  else if (action === 'think') el('path', { d: 'M -12 -278 Q 2 -284 16 -280', fill: 'none', ...stroke(style, 5) }, head);
  else el('path', { d: 'M -17 -283 Q 0 -268 17 -283', fill: 'none', ...stroke(style, 5) }, head);
}

type Gesture = (side: 1 | -1) => { d: string; hand: [number, number] };
const rest: Gesture = (side) => ({ d: `M ${side * 52} -226 Q ${side * 84} -180 ${side * 76} -128`, hand: [side * 76, -124] });

/** `facing` is the side of the stage centre: gestures point that way. */
const ACTION_ARMS: Record<string, (facing: 1 | -1) => [ReturnType<Gesture>, ReturnType<Gesture>]> = {
  idle: (f) => [rest(f), rest(-f as 1 | -1)],
  talk: (f) => [{ d: `M ${f * 52} -226 Q ${f * 100} -180 ${f * 108} -214`, hand: [f * 110, -220] }, rest(-f as 1 | -1)],
  point: (f) => [{ d: `M ${f * 52} -226 Q ${f * 100} -250 ${f * 136} -306`, hand: [f * 140, -312] }, rest(-f as 1 | -1)],
  think: (f) => [{ d: `M ${f * 52} -226 Q ${f * 96} -186 ${f * 36} -250`, hand: [f * 30, -256] }, rest(-f as 1 | -1)],
  react: (f) => [
    { d: `M ${f * 52} -226 Q ${f * 106} -226 ${f * 104} -290`, hand: [f * 104, -296] },
    { d: `M ${-f * 52} -226 Q ${-f * 106} -226 ${-f * 104} -290`, hand: [-f * 104, -296] },
  ],
};

export const CHARACTER_ACTIONS = Object.keys(ACTION_ARMS);

export function drawCharacter(parent: Element, spec: CharacterSpec, style: Style): void {
  const kind = KINDS[spec.kind];
  if (!kind) throw new Error(`Unknown character kind "${spec.kind}"`);
  const gesture = ACTION_ARMS[spec.action];
  if (!gesture) throw new Error(`Unknown character action "${spec.action}"`);
  const facing = spec.position === 'right' ? -1 : 1;

  el('ellipse', { cx: 0, cy: 4, rx: 82, ry: 14, fill: style.palette.outline, opacity: 0.35 }, parent);
  const jump = el('g', { class: spec.action === 'react' ? 'react' : '' }, parent);
  for (const x of [-26, 26]) {
    el('path', { d: `M ${x} -118 L ${x} -14`, stroke: style.palette.outline, 'stroke-width': 40, 'stroke-linecap': 'round' }, jump);
    el('path', { d: `M ${x} -118 L ${x} -14`, stroke: kind.legs(style), 'stroke-width': 28, 'stroke-linecap': 'round' }, jump);
  }
  const upper = el('g', { class: 'breathe' }, jump);
  const [front, back] = gesture(facing);
  arm(upper, back.d, back.hand, kind.sleeve(style), kind.skin(style), style);
  const { head } = kind.draw(upper, style, facing);
  face(head, spec.kind, spec.action, style);
  // The gesturing arm is drawn last so that a hand at the chin stays in front of the face.
  arm(upper, front.d, front.hand, kind.sleeve(style), kind.skin(style), style);
}

/** Looping motion. The stage pauses these and positions them from the frame time. */
export function characterCss(style: Style): string {
  const { bobMs, blinkMs, appearMs } = style.motion;
  return `
    .breathe { animation: breathe ${bobMs}ms ease-in-out infinite; }
    @keyframes breathe { 50% { transform: translateY(-7px); } }
    .blink { animation: blink ${blinkMs}ms linear infinite; transform-box: fill-box; transform-origin: center; }
    @keyframes blink { 0%, 92%, 100% { transform: scaleY(1); } 96% { transform: scaleY(0.1); } }
    .mouth { animation: mouth 330ms ease-in-out infinite alternate; transform-box: fill-box; transform-origin: center; }
    @keyframes mouth { from { transform: scaleY(0.25); } to { transform: scaleY(1.15); } }
    .react { animation: react ${appearMs * 1.4}ms ease-out 1 both; }
    @keyframes react { 0% { transform: translateY(0); } 40% { transform: translateY(-34px); } 100% { transform: translateY(0); } }
    .glow { animation: glow ${bobMs}ms ease-in-out infinite; }
    @keyframes glow { 50% { opacity: 0.45; } }
  `;
}
