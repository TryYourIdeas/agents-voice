import { clamp } from '../motion.ts';
import { el } from '../svg.ts';
import { namedPicture } from './common.ts';
import type { SceneDrawing } from './index.ts';

interface Content {
  layers: number;
  inputLabel: string;
  inputIcon: string;
  outputLabel: string;
  outputIcon: string;
}

const NODES_PER_LAYER = 4;

export const neuralNetwork: SceneDrawing = ({ layer, area, unit, style }, content) => {
  const c = content as unknown as Content;
  const { palette } = style;
  const vertical = area.height > area.width * 0.75;
  // The signal travels down a tall area and across a wide one.
  const along = vertical ? area.height : area.width;
  const across = vertical ? area.width : area.height;
  const endSize = Math.min(along * 0.24, vertical ? 360 * unit : area.width * 0.2);
  const point = (t: number, s: number) => (vertical ? { x: area.x + s, y: area.y + t } : { x: area.x + t, y: area.y + s });
  const middle = across / 2;
  const span = Math.min(across * 0.78, 760 * unit);
  const first = endSize + along * 0.07;
  const gap = (along - 2 * first) / (c.layers - 1);
  const grid = Array.from({ length: c.layers }, (_, l) =>
    Array.from({ length: NODES_PER_LAYER }, (_, n) => point(first + gap * l, middle - span / 2 + (span * n) / (NODES_PER_LAYER - 1))));
  const inputEnd = point(endSize + 8 * unit, middle);
  const outputStart = point(along - endSize - 8 * unit, middle);
  const stops = [[inputEnd], ...grid, [outputStart]];

  const wires = el('g', {}, layer);
  for (let s = 0; s + 1 < stops.length; s++) {
    for (const a of stops[s]) for (const b of stops[s + 1]) el('path', { d: `M ${a.x} ${a.y} L ${b.x} ${b.y}`, stroke: palette.muted, 'stroke-width': 3 * unit, opacity: 0.3 }, wires);
  }
  const signals = Array.from({ length: NODES_PER_LAYER }, () => el('circle', { r: 13 * unit, fill: palette.accent }, layer));
  const nodes = grid.map((column) => column.map((p) => el('circle', { cx: p.x, cy: p.y, r: 30 * unit, fill: palette.surface, stroke: palette.outline, 'stroke-width': style.strokeWidth * unit }, layer)));

  const ends = [
    { icon: c.inputIcon, label: c.inputLabel, centre: endSize / 2 },
    { icon: c.outputIcon, label: c.outputLabel, centre: along - endSize / 2 },
  ].map((end) => {
    const group = el('g', {}, layer);
    const p = point(end.centre, middle);
    const width = vertical ? area.width * 0.52 : endSize;
    const height = vertical ? endSize : Math.min(area.height * 0.6, endSize * 1.1);
    namedPicture(group, { icon: end.icon, label: end.label, x: p.x, y: p.y, width, height, unit, style });
    return group;
  });

  return {
    targets: new Map(),
    update({ localMs, progress }) {
      // One pass of the signal takes twice the flow time; it repeats through the beat.
      const wave = ((localMs / (style.motion.flowMs * 2)) % 1) * (stops.length - 1);
      const step = Math.min(stops.length - 2, Math.floor(wave));
      signals.forEach((signal, i) => {
        const from = stops[step][(i * 3 + step) % stops[step].length];
        const to = stops[step + 1][(i + step * 2) % stops[step + 1].length];
        signal.setAttribute('cx', String(from.x + (to.x - from.x) * (wave - step)));
        signal.setAttribute('cy', String(from.y + (to.y - from.y) * (wave - step)));
      });
      nodes.forEach((column, l) => {
        const heat = clamp(1 - Math.abs(wave - (l + 1)), 0, 1);
        for (const node of column) node.setAttribute('fill', heat > 0.5 ? palette.accent : heat > 0.1 ? palette.ai : palette.surface);
      });
      ends[1].setAttribute('opacity', String(clamp((progress - 0.3) / 0.2, 0.25, 1)));
    },
  };
};
