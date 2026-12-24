import type { StoryboardBeat } from '../types.ts';

const long = (n: number) => 'Wanderlust'.repeat(10).slice(0, n);
/** Words of ordinary length, filled to exactly n characters. */
const words = (n: number) => 'many small words that wrap onto several lines of text here and there again'.repeat(3).slice(0, n).trim();
const items = (prefix: string, count: number, size: number) => Array.from({ length: count }, (_, i) => ({ id: `${prefix}${i + 1}`, label: long(size) }));

/** Every scene of Task 8 with the most content the catalogue allows. */
export const FULL_SCENES: { type: string; content: Record<string, unknown>; ids: string[] }[] = [
  {
    type: 'chat-window',
    content: { messages: [1, 2, 3, 4].map((i) => ({ id: `m${i}`, from: i % 2 ? 'user' : 'ai', text: i === 4 ? long(80) : words(80) })) },
    ids: ['m1', 'm2', 'm3', 'm4'],
  },
  {
    type: 'neural-network',
    content: { layers: 4, inputLabel: long(18), inputIcon: 'document', outputLabel: words(18), outputIcon: 'email' },
    ids: [],
  },
  {
    type: 'shield-attack',
    content: { asset: long(18), assetIcon: 'robot', attacks: items('a', 3, 18).map((a) => ({ ...a, icon: 'email' })), outcome: 'blocked' },
    ids: ['a1', 'a2', 'a3'],
  },
  {
    type: 'shield-attack',
    content: { asset: words(18), assetIcon: 'database', attacks: items('a', 3, 18).map((a) => ({ ...a, icon: 'webpage' })), outcome: 'breached' },
    ids: ['a1', 'a2', 'a3'],
  },
  {
    type: 'document-pipeline',
    content: { documents: items('d', 4, 18), processor: long(18), processorIcon: 'robot', result: words(18), resultIcon: 'document' },
    ids: ['d1', 'd2', 'd3', 'd4'],
  },
  {
    type: 'comparison',
    content: {
      left: { title: long(18), icon: 'person', items: items('l', 3, 24) },
      right: { title: words(18), icon: 'robot', items: [1, 2, 3].map((i) => ({ id: `r${i}`, label: words(24) })) },
    },
    ids: ['l1', 'l2', 'l3', 'r1', 'r2', 'r3'],
  },
];

export const CAST: StoryboardBeat['characters'] = [
  { id: 'bot', kind: 'ai', action: 'talk', position: 'left' },
  { id: 'ana', kind: 'person', action: 'react', position: 'right' },
];
