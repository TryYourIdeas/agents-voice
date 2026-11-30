// The recurring cast. Descriptions are in characters.json; how to reuse them is in README.md.
import { attacker } from './attacker.ts';
import { person } from './person.ts';
import { robot } from './robot.ts';
import { ACTION_ARMS, arm, el } from './shared.ts';
import type { CharacterDesign, CharacterTheme } from './shared.ts';

export { CHARACTER_HEIGHT, DEFAULT_THEME, characterCss } from './shared.ts';
export type { CharacterTheme } from './shared.ts';

export interface CharacterSpec {
  id: string;
  /** A key of CHARACTER_KINDS. */
  kind: string;
  /** One of CHARACTER_ACTIONS. */
  action: string;
  position: 'left' | 'center' | 'right';
}

/** The robot's id is "ai": storyboards use it to mean the AI agent. */
const KINDS: Record<string, CharacterDesign> = { person, attacker, ai: robot };

export const CHARACTER_KINDS = Object.keys(KINDS);
export const CHARACTER_ACTIONS = Object.keys(ACTION_ARMS);

export function drawCharacter(parent: Element, spec: CharacterSpec, theme: CharacterTheme): void {
  const kind = Object.hasOwn(KINDS, spec.kind) ? KINDS[spec.kind] : undefined;
  if (!kind) throw new Error(`Unknown character kind "${spec.kind}"`);
  const gesture = ACTION_ARMS[spec.action];
  if (!gesture) throw new Error(`Unknown character action "${spec.action}"`);
  const facing = spec.position === 'right' ? -1 : 1;

  el('ellipse', { cx: 0, cy: 4, rx: 82, ry: 14, fill: theme.palette.outline, opacity: 0.35 }, parent);
  const jump = el('g', { class: spec.action === 'react' ? 'react' : '' }, parent);
  for (const x of [-26, 26]) {
    el('path', { d: `M ${x} -118 L ${x} -14`, stroke: theme.palette.outline, 'stroke-width': 40, 'stroke-linecap': 'round' }, jump);
    el('path', { d: `M ${x} -118 L ${x} -14`, stroke: kind.legs(theme), 'stroke-width': 28, 'stroke-linecap': 'round' }, jump);
  }
  const upper = el('g', { class: 'breathe' }, jump);
  const [front, back] = gesture(facing);
  arm(upper, back.d, back.hand, kind.sleeve(theme), kind.skin(theme), theme);
  const { head } = kind.draw(upper, theme);
  kind.face(head, spec.action, theme);
  // The gesturing arm is drawn last so that a hand at the chin stays in front of the face.
  arm(upper, front.d, front.hand, kind.sleeve(theme), kind.skin(theme), theme);
}
