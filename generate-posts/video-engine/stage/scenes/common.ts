import { drawIcon } from '../icons.ts';
import { ease } from '../motion.ts';
import { el, textBlock } from '../svg.ts';
import type { Style } from '../../types.ts';
import type { FrameState } from './index.ts';

export interface NamedPicture {
  icon: string;
  label: string;
  /** Centre of the whole block. */
  x: number;
  y: number;
  width: number;
  height: number;
  nameHeight?: number;
  unit: number;
  style: Style;
}

/** A picture of someone or something, with its name underneath. */
export function namedPicture(parent: Element, o: NamedPicture): void {
  const { palette, style, unit } = { ...o, palette: o.style.palette };
  const nameHeight = o.nameHeight ?? Math.min(o.height * 0.24, 84 * unit);
  const pictureSpace = o.height - nameHeight;
  drawIcon(parent, o.icon, o.x, o.y - o.height / 2 + pictureSpace / 2, Math.min(pictureSpace, o.width), style);
  const nameY = o.y + o.height / 2 - nameHeight / 2;
  el('rect', {
    x: o.x - o.width / 2, y: nameY - nameHeight / 2, width: o.width, height: nameHeight,
    rx: Math.min(style.cornerRadius * unit, nameHeight / 2),
    fill: palette.surface, stroke: palette.accent, 'stroke-width': style.strokeWidth * unit,
  }, parent);
  textBlock(parent, {
    text: o.label, x: o.x, y: nameY, maxWidth: o.width * 0.9, maxHeight: nameHeight * 0.92,
    size: style.fontSizes.label * unit, family: style.fontFamily, color: palette.ink, weight: 700,
  });
}

/**
 * Shows an element at its turn (a fraction of the beat), unless an "appear" cue decides when.
 * `inner` is the element's own group: the cue animates the group around it.
 */
export function reveal(inner: SVGElement, id: string, turn: number, frame: FrameState, appearMs: number, durationScale: number): number {
  const p = frame.cued(id) ? 1 : ease('outCubic', (frame.progress - turn) / (appearMs / durationScale));
  inner.setAttribute('opacity', String(p));
  return p;
}

/** The beat's length, recovered from the frame, for animations timed in milliseconds. */
export function durationOf(frame: FrameState): number {
  return frame.progress > 0 ? frame.localMs / frame.progress : 1;
}
