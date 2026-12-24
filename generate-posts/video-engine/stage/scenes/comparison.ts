import { drawIcon } from '../icons.ts';
import { lerp } from '../motion.ts';
import { el, textBlock } from '../svg.ts';
import { durationOf, reveal } from './common.ts';
import type { SceneDrawing, Target } from './index.ts';

interface Panel {
  title: string;
  icon: string;
  items: { id: string; label: string }[];
}

export const comparison: SceneDrawing = ({ layer, area, unit, style }, content) => {
  const { left, right } = content as unknown as { left: Panel; right: Panel };
  const { palette, fontSizes, fontFamily: family, strokeWidth } = style;
  const stacked = area.height > area.width * 0.75;
  const gap = 36 * unit;
  const width = stacked ? area.width : (area.width - gap) / 2;
  const height = stacked ? (area.height - gap) / 2 : Math.min(area.height, 820 * unit);
  const targets = new Map<string, Target>();

  const panels = [left, right].map((panel, side) => {
    const x = area.x + (stacked ? 0 : side * (width + gap));
    const y = stacked ? area.y + side * (height + gap) : area.y + (area.height - height) / 2;
    const group = el('g', {}, layer);
    el('rect', { x, y, width, height, rx: style.cornerRadius * unit, fill: palette.backgroundAccent, stroke: side ? palette.accent : palette.muted, 'stroke-width': strokeWidth * unit }, group);
    const header = Math.min(height * 0.34, 250 * unit);
    const picture = Math.min(header * 0.92, width * 0.3);
    const holder = el('g', {}, group);
    drawIcon(holder, panel.icon, x + picture / 2 + 24 * unit, y + header / 2, picture, style);
    const titleX = x + picture + 48 * unit;
    textBlock(group, {
      text: panel.title, x: (titleX + x + width - 20 * unit) / 2, y: y + header / 2, maxWidth: x + width - 20 * unit - titleX, maxHeight: header * 0.8,
      size: fontSizes.heading * unit, family, color: palette.textOnDark, weight: 700,
    });
    const row = (height - header - 16 * unit) / 3;
    const items = panel.items.map((item, i) => {
      const middle = y + header + row * (i + 0.5);
      const itemGroup = el('g', { 'data-id': item.id }, layer);
      const inner = el('g', {}, itemGroup);
      el('rect', { x: x + 24 * unit, y: middle - row * 0.42, width: width - 48 * unit, height: row * 0.84, rx: Math.min(style.cornerRadius * unit, row * 0.3), fill: palette.surface }, inner);
      textBlock(inner, { text: item.label, x: x + width / 2, y: middle, maxWidth: width - 90 * unit, maxHeight: row * 0.78, size: fontSizes.label * unit, family, color: palette.ink, weight: 700 });
      targets.set(item.id, { element: itemGroup, x: x + width / 2, y: middle });
      return { id: item.id, inner };
    });
    return { items, holder };
  });

  const all = panels.flatMap((panel) => panel.items);
  return {
    targets,
    update(frame) {
      // The left side is told first, then the right.
      all.forEach((item, i) => {
        const turn = lerp(0.1, 0.78, i / Math.max(1, all.length - 1));
        const p = reveal(item.inner, item.id, turn, frame, style.motion.appearMs, durationOf(frame));
        item.inner.setAttribute('transform', `translate(${(1 - p) * -50 * unit} 0)`);
      });
      panels.forEach((panel, i) => panel.holder.setAttribute('transform', `translate(0 ${Math.sin(frame.localMs / 380 + i * 2) * 6 * unit})`));
    },
  };
};
