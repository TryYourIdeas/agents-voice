import { CHARACTER_HEIGHT, drawCharacter } from '../../assets/characters/index.ts';
import { el } from './svg.ts';
import type { Style } from '../types.ts';

/** Objects are drawn in a 200 by 200 box centred on (0, 0). */
type Draw = (parent: Element, style: Style) => void;

const outlined = (style: Style, fill: string) => ({ fill, stroke: style.palette.outline, 'stroke-width': 7, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' });

function textLines(parent: Element, x: number, y: number, widths: number[], color: string): void {
  widths.forEach((width, i) => el('rect', { x, y: y + i * 26, width, height: 11, rx: 5, fill: color }, parent));
}

function envelope(parent: Element, style: Style, fill: string, badge: string): void {
  el('rect', { x: -94, y: -62, width: 188, height: 128, rx: 14, ...outlined(style, fill) }, parent);
  el('path', { d: 'M -88 -54 L 0 14 L 88 -54', ...outlined(style, 'none') }, parent);
  el('circle', { cx: 78, cy: -54, r: 22, ...outlined(style, badge) }, parent);
}

const OBJECTS: Record<string, Draw> = {
  webpage(parent, style) {
    el('rect', { x: -95, y: -76, width: 190, height: 152, rx: 14, ...outlined(style, style.palette.surface) }, parent);
    el('path', { d: 'M -95 -40 L 95 -40', ...outlined(style, 'none') }, parent);
    [style.palette.bad, style.palette.accent, style.palette.good].forEach((color, i) => el('circle', { cx: -74 + i * 22, cy: -58, r: 7, fill: color }, parent));
    el('rect', { x: -72, y: -22, width: 56, height: 44, rx: 6, fill: style.palette.ai }, parent);
    textLines(parent, -4, -20, [76, 62], style.palette.muted);
    textLines(parent, -72, 34, [144], style.palette.person);
  },
  document(parent, style) {
    el('path', { d: 'M -66 -92 L 30 -92 L 66 -56 L 66 92 L -66 92 Z', ...outlined(style, style.palette.surface) }, parent);
    el('path', { d: 'M 30 -92 L 30 -56 L 66 -56', ...outlined(style, style.palette.muted) }, parent);
    textLines(parent, -44, -28, [88, 88, 62, 80], style.palette.muted);
  },
  database(parent, style) {
    for (const y of [38, -8, -54]) {
      el('path', { d: `M -72 ${y} L -72 ${y + 34} A 72 24 0 0 0 72 ${y + 34} L 72 ${y} Z`, ...outlined(style, style.palette.good) }, parent);
      el('ellipse', { cx: 0, cy: y, rx: 72, ry: 24, ...outlined(style, '#8be3da') }, parent);
    }
  },
  server(parent, style) {
    for (const y of [-86, -28, 30]) {
      el('rect', { x: -78, y, width: 156, height: 52, rx: 10, ...outlined(style, style.palette.muted) }, parent);
      el('circle', { cx: -50, cy: y + 26, r: 9, fill: style.palette.good, class: 'glow' }, parent);
      el('rect', { x: -22, y: y + 21, width: 76, height: 10, rx: 5, fill: style.palette.outline }, parent);
    }
  },
  email(parent, style) {
    envelope(parent, style, style.palette.surface, style.palette.bad);
  },
  'malicious-email'(parent, style) {
    envelope(parent, style, style.palette.bad, style.palette.accent);
  },
  shield(parent, style) {
    el('path', { d: 'M 0 -92 L 74 -64 L 70 14 Q 58 68 0 94 Q -58 68 -70 14 L -74 -64 Z', ...outlined(style, style.palette.good) }, parent);
    el('path', { d: 'M -30 0 L -8 24 L 34 -26', fill: 'none', stroke: style.palette.surface, 'stroke-width': 18, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, parent);
  },
  tool(parent, style) {
    for (let angle = 0; angle < 360; angle += 45) {
      el('rect', { x: -17, y: -92, width: 34, height: 40, rx: 7, ...outlined(style, style.palette.accent), transform: `rotate(${angle})` }, parent);
    }
    el('circle', { cx: 0, cy: 0, r: 62, ...outlined(style, style.palette.accent) }, parent);
    el('circle', { cx: 0, cy: 0, r: 23, ...outlined(style, style.palette.backgroundAccent) }, parent);
  },
};

/** People and robots are the same figures as the characters, so the cast looks the same everywhere. */
const FIGURES: Record<string, string> = { person: 'person', attacker: 'attacker', robot: 'ai' };

export const ICON_NAMES = [...Object.keys(FIGURES), ...Object.keys(OBJECTS)];

/** Draws a picture inside a square of the given size centred on (x, y). */
export function drawIcon(parent: Element, name: string, x: number, y: number, size: number, style: Style): void {
  const holder = el('g', { 'data-icon': name }, parent);
  if (Object.hasOwn(FIGURES, name)) {
    const scale = size / (CHARACTER_HEIGHT + 30);
    const inner = el('g', { transform: `translate(${x} ${y + size / 2 - 8 * scale}) scale(${scale})` }, holder);
    drawCharacter(inner, { id: name, kind: FIGURES[name], action: 'idle', position: 'center' }, style);
  } else if (Object.hasOwn(OBJECTS, name)) {
    OBJECTS[name](el('g', { transform: `translate(${x} ${y}) scale(${(size / 200) * 0.92})` }, holder), style);
  } else {
    throw new Error(`No picture named "${name}"`);
  }
}
