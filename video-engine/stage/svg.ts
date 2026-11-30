import { wrapText } from './text.ts';

const NS = 'http://www.w3.org/2000/svg';
const LINE_HEIGHT = 1.22;

type Attrs = Record<string, string | number>;

export function el<K extends keyof SVGElementTagNameMap>(name: K, attrs: Attrs, parent: Element): SVGElementTagNameMap[K] {
  const node = document.createElementNS(NS, name) as SVGElementTagNameMap[K];
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  parent.appendChild(node);
  return node;
}

const canvas = () => document.createElement('canvas').getContext('2d')!;
let context: CanvasRenderingContext2D | undefined;

// Text is measured large and scaled down: small sizes are rounded differently by canvas and SVG.
const MEASURE_SIZE = 100;

export function measureText(text: string, size: number, weight: number, family: string): number {
  context ??= canvas();
  context.font = `${weight} ${MEASURE_SIZE}px "${family}"`;
  return (context.measureText(text).width * size) / MEASURE_SIZE;
}

export interface TextOptions {
  text: string;
  /** Horizontal anchor point, and the vertical middle of the block. */
  x: number;
  y: number;
  maxWidth: number;
  maxHeight: number;
  size: number;
  family: string;
  color: string;
  weight?: 400 | 700;
  anchor?: 'start' | 'middle' | 'end';
  /** An outline behind the letters, for text drawn over lines. */
  halo?: { color: string; width: number };
}

export interface TextBox {
  width: number;
  height: number;
}

/** Wraps text and shrinks it until it fits the box. Model text is only ever set through textContent. */
export function textBlock(parent: Element, o: TextOptions): TextBox {
  const weight = o.weight ?? 400;
  const limit = o.maxWidth * 0.97;
  let size = o.size;
  let lines: string[] = [];
  const words = o.text.split(/\s+/).filter(Boolean);
  for (;;) {
    const measure = (s: string) => measureText(s, size, weight, o.family);
    lines = wrapText(o.text, limit, measure);
    const fits = lines.length * size * LINE_HEIGHT <= o.maxHeight;
    // Shrink before breaking a word apart, but not below 60% of the intended size for that alone.
    const brokenWord = words.some((word) => measure(word) > limit);
    if (size <= 5 || (fits && (!brokenWord || size <= o.size * 0.6))) break;
    size *= 0.93;
  }
  const height = lines.length * size * LINE_HEIGHT;
  let width = 0;
  lines.forEach((line, i) => {
    width = Math.max(width, measureText(line, size, weight, o.family));
    const node = el('text', {
      x: o.x,
      y: o.y - height / 2 + (i + 0.5) * size * LINE_HEIGHT,
      'font-family': o.family,
      'font-size': size,
      'font-weight': weight,
      fill: o.color,
      'text-anchor': o.anchor ?? 'middle',
      'dominant-baseline': 'central',
      'data-max-width': o.maxWidth,
      ...(o.halo && { stroke: o.halo.color, 'stroke-width': o.halo.width, 'stroke-linejoin': 'round', 'paint-order': 'stroke' }),
    }, parent);
    node.textContent = line;
  });
  return { width, height };
}
