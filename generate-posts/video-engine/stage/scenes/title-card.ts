import { ease } from '../motion.ts';
import { el, textBlock } from '../svg.ts';
import type { SceneDrawing } from './index.ts';

export const titleCard: SceneDrawing = ({ layer, area, unit, style }, content) => {
  const { title, subtitle } = content as { title: string; subtitle?: string };
  const { palette, fontSizes, fontFamily: family } = style;
  const x = area.x + area.width / 2;
  const middle = area.y + area.height / 2;

  const titleGroup = el('g', {}, layer);
  textBlock(titleGroup, {
    text: title, x, y: middle - area.height * 0.14, maxWidth: area.width * 0.92, maxHeight: area.height * 0.4,
    size: fontSizes.title * unit, family, color: palette.textOnDark, weight: 700,
  });
  const barWidth = area.width * 0.5;
  const bar = el('rect', { y: middle + area.height * 0.1, height: 12 * unit, rx: 6 * unit, fill: palette.accent }, layer);
  const subtitleGroup = el('g', {}, layer);
  if (subtitle) {
    textBlock(subtitleGroup, {
      text: subtitle, x, y: middle + area.height * 0.25, maxWidth: area.width * 0.85, maxHeight: area.height * 0.22,
      size: fontSizes.heading * unit, family, color: palette.muted,
    });
  }

  return {
    targets: new Map(),
    update({ localMs }) {
      const enter = ease('outCubic', localMs / style.motion.appearMs);
      titleGroup.setAttribute('transform', `translate(0 ${(1 - enter) * 40 * unit})`);
      titleGroup.setAttribute('opacity', String(enter));
      const grow = ease('inOutCubic', (localMs - style.motion.appearMs * 0.6) / (style.motion.appearMs * 1.6));
      bar.setAttribute('x', String(x - (barWidth * grow) / 2));
      bar.setAttribute('width', String(barWidth * grow));
      subtitleGroup.setAttribute('opacity', String(ease('linear', (localMs - style.motion.appearMs) / style.motion.appearMs)));
    },
  };
};
