import { clamp, ease } from '../motion.ts';
import { el, textBlock } from '../svg.ts';
import type { SceneDrawing } from './index.ts';

export const characterScene: SceneDrawing = ({ layer, area, unit, style, speakerX }, content) => {
  const { bubble, bubbleType } = content as { bubble: string; bubbleType: 'say' | 'think' };
  const { palette, fontSizes, fontFamily: family, strokeWidth } = style;
  const width = area.width * 0.82;
  const height = Math.min(area.height * 0.6, 460 * unit);
  const centre = area.x + area.width / 2;
  const speaker = speakerX ?? centre;
  const x = clamp(speaker, area.x + width / 2, area.x + area.width - width / 2);
  const bottom = area.y + area.height - Math.min(area.height * 0.16, 110 * unit);
  const group = el('g', {}, layer);
  const tipX = clamp(speaker, x - width * 0.4, x + width * 0.4);
  const outline = { fill: palette.surface, stroke: palette.outline, 'stroke-width': strokeWidth * unit };

  const dots: SVGCircleElement[] = [];
  if (bubbleType === 'say') {
    el('path', { d: `M ${tipX - 40 * unit} ${bottom - 8 * unit} L ${speaker} ${area.y + area.height} L ${tipX + 40 * unit} ${bottom - 8 * unit} Z`, ...outline }, group);
  } else {
    [0.35, 0.72].forEach((step, i) => {
      dots.push(el('circle', { cx: tipX + (speaker - tipX) * step, cy: bottom + (area.y + area.height - bottom) * step, r: (24 - i * 9) * unit, ...outline }, group));
    });
  }
  el('rect', { x: x - width / 2, y: bottom - height, width, height, rx: (bubbleType === 'think' ? 110 : style.cornerRadius) * unit, ...outline }, group);
  textBlock(group, {
    text: bubble, x, y: bottom - height / 2, maxWidth: width * 0.84, maxHeight: height * 0.8,
    size: fontSizes.heading * unit * 1.15, family, color: palette.ink, weight: 700,
  });

  return {
    targets: new Map(),
    update({ localMs }) {
      const enter = ease('outBack', localMs / style.motion.appearMs);
      const float = Math.sin((localMs / style.motion.bobMs) * Math.PI * 2) * 6 * unit;
      group.setAttribute('transform', `translate(0 ${float + (1 - enter) * 60 * unit})`);
      group.setAttribute('opacity', String(clamp(enter, 0, 1)));
      dots.forEach((dot, i) => dot.setAttribute('opacity', String(ease('linear', localMs / style.motion.appearMs - i * 0.3))));
    },
  };
};
