import { drawIcon } from '../icons.ts';
import { el, textBlock } from '../svg.ts';
import type { SceneDrawing, Target } from './index.ts';

interface Content {
  nodes: { id: string; label: string; icon: string }[];
  links: { from: string; to: string; label?: string }[];
}

interface Link {
  from: string;
  to: string;
  group: SVGGElement;
  path: SVGPathElement;
  dots: SVGCircleElement[];
}

export const flowDiagram: SceneDrawing = ({ layer, area, unit, style }, content) => {
  const { nodes, links } = content as unknown as Content;
  const { palette, fontSizes, fontFamily: family, strokeWidth } = style;
  const vertical = area.height > area.width * 0.75;
  const count = nodes.length;

  // Nodes run down a column, or along a row when the area is wide.
  const along = vertical ? area.height : area.width;
  const slot = along / count;
  const boxW = vertical ? area.width * 0.56 : slot * 0.6;
  // Each part is a picture with its name underneath.
  const boxH = vertical ? Math.min(slot * 0.72, 400 * unit) : Math.min(area.height * 0.56, 420 * unit);
  const nameH = Math.min(boxH * 0.22, 84 * unit);
  // Arrows stop short of the figures they join.
  const clear = 16 * unit;
  const pictureH = Math.min(boxH - nameH, boxW);
  const centres = nodes.map((_, i) => ({
    x: vertical ? area.x + area.width / 2 : area.x + slot * (i + 0.5),
    y: vertical ? area.y + slot * (i + 0.5) : area.y + area.height / 2,
  }));
  const index = new Map(nodes.map((node, i) => [node.id, i]));

  const linkLayer = el('g', {}, layer);
  const targets = new Map<string, Target>();
  nodes.forEach((node, i) => {
    const { x, y } = centres[i];
    const group = el('g', { 'data-id': node.id }, layer);
    drawIcon(group, node.icon, x, y - boxH / 2 + (boxH - nameH) / 2, pictureH, style);
    const nameY = y + boxH / 2 - nameH / 2;
    el('rect', {
      x: x - boxW / 2, y: nameY - nameH / 2, width: boxW, height: nameH, rx: Math.min(style.cornerRadius * unit, nameH / 2),
      fill: palette.surface, stroke: palette.accent, 'stroke-width': strokeWidth * unit,
    }, group);
    textBlock(group, {
      text: node.label, x, y: nameY, maxWidth: boxW * 0.9, maxHeight: nameH * 0.92,
      size: fontSizes.label * unit, family, color: palette.ink, weight: 700,
    });
    targets.set(node.id, { element: group, x, y });
  });

  let detour = 0;
  const drawn: Link[] = links.map((link) => {
    const i = index.get(link.from)!;
    const j = index.get(link.to)!;
    const a = centres[i];
    const b = centres[j];
    const direction = Math.sign(j - i) || 1;
    const adjacent = Math.abs(j - i) === 1;
    const twoWay = links.some((other) => other.from === link.to && other.to === link.from);
    let d: string;
    let side = 1;
    if (adjacent) {
      side = twoWay ? direction : 1;
      const shift = twoWay ? side * (vertical ? boxW : boxH) * 0.2 : 0;
      d = vertical
        ? `M ${a.x + shift} ${a.y + direction * (boxH / 2 + clear)} L ${b.x + shift} ${b.y - direction * (boxH / 2 + clear)}`
        : `M ${a.x + direction * (boxW / 2 + clear)} ${a.y + shift} L ${b.x - direction * (boxW / 2 + clear)} ${b.y + shift}`;
    } else {
      // Links that skip nodes bow out to alternate sides so they do not cross the boxes.
      side = detour++ % 2 === 0 ? 1 : -1;
      if (vertical) {
        const edge = a.x + side * (boxW / 2 + clear);
        const bow = a.x + side * area.width * 0.47;
        d = `M ${edge} ${a.y} C ${bow} ${a.y} ${bow} ${b.y} ${edge} ${b.y}`;
      } else {
        const edge = a.y + side * (boxH / 2 + clear);
        const bow = a.y + side * area.height * 0.46;
        d = `M ${a.x} ${edge} C ${a.x} ${bow} ${b.x} ${bow} ${b.x} ${edge}`;
      }
    }
    const group = el('g', {}, linkLayer);
    const path = el('path', { d, 'data-line': '', fill: 'none', stroke: palette.muted, 'stroke-width': strokeWidth * unit, 'stroke-linecap': 'round' }, group);
    const length = path.getTotalLength();
    const tip = path.getPointAtLength(length);
    const back = path.getPointAtLength(Math.max(0, length - 2));
    const angle = (Math.atan2(tip.y - back.y, tip.x - back.x) * 180) / Math.PI;
    const head = 22 * unit;
    el('path', { 'data-arrow': '', d: `M 0 0 L ${-head} ${-head * 0.65} L ${-head} ${head * 0.65} Z`, fill: palette.muted, transform: `translate(${tip.x} ${tip.y}) rotate(${angle})` }, group);
    // Short links carry fewer dots so that each one stays distinct.
    const count = Math.max(1, Math.min(3, Math.floor(length / (90 * unit))));
    const dots = Array.from({ length: count }, () => el('circle', { r: 10 * unit, fill: palette.good }, group));

    if (link.label) {
      const middle = path.getPointAtLength(length / 2);
      const beside = adjacent && vertical;
      // Along a row, a label must fit the gap between two boxes.
      const maxWidth = beside ? (area.width - boxW) / 2 + boxW * 0.18 : vertical ? area.width * 0.2 : slot - boxW - 20 * unit;
      const maxHeight = beside ? Math.max(slot - boxH, 40 * unit) : 120 * unit;
      const labelX = beside ? middle.x + side * 20 * unit : middle.x;
      const inset = beside ? 0 : Math.min(0, area.x + area.width - (labelX + maxWidth / 2)) + Math.max(0, area.x - (labelX - maxWidth / 2));
      textBlock(group, {
        text: link.label, x: labelX + inset,
        // Along a row, the label sits on the outer side of its line.
        y: beside ? middle.y : middle.y + (vertical ? 0 : (adjacent && twoWay && side < 0) || !adjacent ? side * 36 * unit : -36 * unit),
        maxWidth: beside ? Math.min(maxWidth, side > 0 ? area.x + area.width - labelX : labelX - area.x) : maxWidth,
        maxHeight, size: fontSizes.body * unit * 0.85, family, color: palette.accent, weight: 700,
        anchor: beside ? (side > 0 ? 'start' : 'end') : 'middle',
      });
    }
    return { from: link.from, to: link.to, group, path, dots };
  });

  return {
    targets,
    update({ localMs, shown }) {
      drawn.forEach((link, i) => {
        const visibility = Math.min(shown(link.from), shown(link.to));
        link.group.setAttribute('opacity', String(visibility));
        const length = link.path.getTotalLength();
        link.dots.forEach((dot, k) => {
          const phase = (localMs / style.motion.flowMs + k / link.dots.length + i * 0.17) % 1;
          const point = link.path.getPointAtLength(phase * length);
          dot.setAttribute('cx', String(point.x));
          dot.setAttribute('cy', String(point.y));
          dot.setAttribute('opacity', String(Math.min(1, Math.sin(phase * Math.PI) * 3)));
        });
      });
    },
  };
};
