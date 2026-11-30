import { drawIcon } from '../icons.ts';
import { clamp, ease, lerp } from '../motion.ts';
import { el } from '../svg.ts';
import { namedPicture } from './common.ts';
import type { SceneDrawing, Target } from './index.ts';

interface Content {
  documents: { id: string; label: string }[];
  processor: string;
  processorIcon: string;
  result: string;
  resultIcon: string;
}

export const documentPipeline: SceneDrawing = ({ layer, area, unit, style }, content) => {
  const c = content as unknown as Content;
  const { palette } = style;
  const vertical = area.height > area.width * 0.75;
  const count = c.documents.length;

  const columns = vertical ? Math.min(count, 2) : 1;
  const rows = Math.ceil(count / columns);
  const documents = vertical
    ? { x: area.x, y: area.y, width: area.width, height: area.height * (rows > 1 ? 0.44 : 0.26) }
    : { x: area.x, y: area.y, width: area.width * 0.26, height: area.height };
  const cell = { width: documents.width / columns, height: documents.height / rows };
  const processor = vertical
    ? { x: area.x + area.width / 2, y: area.y + area.height * 0.62, width: area.width * 0.5, height: area.height * 0.25 }
    : { x: area.x + area.width * 0.52, y: area.y + area.height / 2, width: area.width * 0.24, height: area.height * 0.7 };
  const result = vertical
    ? { x: processor.x, y: area.y + area.height * 0.89, width: area.width * 0.56, height: area.height * 0.21 }
    : { x: area.x + area.width * 0.86, y: processor.y, width: area.width * 0.26, height: area.height * 0.6 };

  const flights = el('g', {}, layer);
  const targets = new Map<string, Target>();
  const sources = c.documents.map((document, i) => {
    const x = documents.x + cell.width * ((i % columns) + 0.5);
    const y = documents.y + cell.height * (Math.floor(i / columns) + 0.5);
    const group = el('g', { 'data-id': document.id }, layer);
    namedPicture(group, { icon: 'document', label: document.label, x, y, width: cell.width * 0.9, height: Math.min(cell.height * 0.94, 340 * unit), unit, style });
    targets.set(document.id, { element: group, x, y });
    return { id: document.id, x, y };
  });

  const arrow = el('path', {
    d: vertical
      ? `M ${processor.x} ${processor.y + processor.height / 2 + 8 * unit} L ${result.x} ${result.y - result.height / 2 - 8 * unit}`
      : `M ${processor.x + processor.width / 2 + 8 * unit} ${processor.y} L ${result.x - result.width / 2 - 8 * unit} ${result.y}`,
    stroke: palette.good, 'stroke-width': 14 * unit, 'stroke-linecap': 'round',
  }, layer);
  const processorGroup = el('g', {}, layer);
  namedPicture(processorGroup, { icon: c.processorIcon, label: c.processor, ...processor, unit, style });
  const resultGroup = el('g', {}, layer);
  namedPicture(resultGroup, { icon: c.resultIcon, label: c.result, ...result, unit, style });

  // A copy of each document travels into the processor, one after another.
  const copies = sources.map(() => {
    const copy = el('g', {}, flights);
    drawIcon(copy, 'document', 0, 0, 110 * unit, style);
    return copy;
  });

  return {
    targets,
    update({ progress, localMs, shown }) {
      let reading = 0;
      copies.forEach((copy, i) => {
        const p = clamp((progress - 0.08 - (i * 0.5) / count) / 0.22, 0, 1);
        const travel = ease('inOutCubic', p);
        const source = sources[i];
        copy.setAttribute('transform', `translate(${lerp(source.x, processor.x, travel)} ${lerp(source.y, processor.y, travel)}) scale(${1 - 0.55 * travel})`);
        copy.setAttribute('opacity', String(p > 0 && p < 1 ? shown(source.id) : 0));
        if (p > 0.85 && p < 1) reading = 1;
      });
      const done = ease('outBack', (progress - 0.68) / 0.16);
      resultGroup.setAttribute('opacity', String(clamp(done, 0, 1)));
      resultGroup.setAttribute('transform', `translate(${result.x} ${result.y}) scale(${0.7 + 0.3 * done}) translate(${-result.x} ${-result.y})`);
      arrow.setAttribute('opacity', String(clamp((progress - 0.62) / 0.08, 0, 1)));
      const bob = Math.sin(localMs / 240) * 4 * unit;
      processorGroup.setAttribute('transform', `translate(0 ${bob})`);
      processorGroup.style.filter = reading ? `drop-shadow(0 0 ${24 * unit}px ${palette.good})` : '';
    },
  };
};
