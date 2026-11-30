import { drawIcon } from '../icons.ts';
import { el, textBlock } from '../svg.ts';
import { durationOf, reveal } from './common.ts';
import type { SceneDrawing, Target } from './index.ts';

interface Content {
  messages: { id: string; from: 'user' | 'ai'; text: string }[];
}

export const chatWindow: SceneDrawing = ({ layer, area, unit, style }, content) => {
  const { messages } = content as unknown as Content;
  const { palette, fontSizes, fontFamily: family, strokeWidth } = style;
  const height = Math.min(area.height, 300 * unit * messages.length + 90 * unit);
  const top = area.y + (area.height - height) / 2;
  const header = Math.min(90 * unit, height * 0.12);
  el('rect', { x: area.x, y: top, width: area.width, height, rx: style.cornerRadius * unit, fill: palette.backgroundAccent, stroke: palette.muted, 'stroke-width': strokeWidth * unit }, layer);
  el('path', { d: `M ${area.x} ${top + header} h ${area.width}`, stroke: palette.muted, 'stroke-width': strokeWidth * unit * 0.6 }, layer);
  [palette.bad, palette.accent, palette.good].forEach((fill, i) => el('circle', { cx: area.x + (50 + i * 40) * unit, cy: top + header / 2, r: 12 * unit, fill }, layer));

  const row = (height - header) / messages.length;
  const avatar = Math.min(row * 0.86, area.width * 0.17);
  const pad = 22 * unit;
  const bubbleW = area.width - avatar - 4 * pad;
  const bubbleH = Math.min(row * 0.82, 250 * unit);
  const targets = new Map<string, Target>();
  const rows = messages.map((message, i) => {
    const y = top + header + row * (i + 0.5);
    const robot = message.from === 'ai';
    const group = el('g', { 'data-id': message.id }, layer);
    const inner = el('g', {}, group);
    // The person speaks from the right, the robot from the left.
    const avatarX = robot ? area.x + pad + avatar / 2 : area.x + area.width - pad - avatar / 2;
    const bubbleX = robot ? area.x + 2 * pad + avatar : area.x + 2 * pad;
    drawIcon(inner, robot ? 'robot' : 'person', avatarX, y, avatar, style);
    el('rect', { x: bubbleX, y: y - bubbleH / 2, width: bubbleW, height: bubbleH, rx: style.cornerRadius * unit, fill: robot ? palette.surface : palette.ai }, inner);
    textBlock(inner, {
      text: message.text, x: bubbleX + bubbleW / 2, y, maxWidth: bubbleW * 0.9, maxHeight: bubbleH * 0.86,
      size: fontSizes.body * unit * 1.1, family, color: palette.ink,
    });
    targets.set(message.id, { element: group, x: bubbleX + bubbleW / 2, y });
    const dots = el('g', {}, layer);
    const typing = robot ? [0, 1, 2].map((k) => el('circle', { cx: bubbleX + (40 + k * 34) * unit, cy: y, r: 11 * unit, fill: palette.muted }, dots)) : [];
    return { message, inner, dots, typing, turn: 0.04 + (i * 0.72) / messages.length };
  });

  return {
    targets,
    update(frame) {
      for (const item of rows) {
        const p = reveal(item.inner, item.message.id, item.turn, frame, style.motion.appearMs, durationOf(frame));
        // While the robot's answer is on its way, dots show that it is writing.
        const waiting = !frame.cued(item.message.id) && p < 0.05 && frame.progress > item.turn - 0.16;
        item.dots.setAttribute('opacity', waiting ? '1' : '0');
        item.typing.forEach((dot, k) => dot.setAttribute('opacity', String(0.35 + 0.65 * Math.abs(Math.sin(frame.localMs / 220 - k * 0.8)))));
      }
    },
  };
};
