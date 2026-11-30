// The AI agent: a robot, so that it can never be mistaken for a person. See characters.json.
import { el, stroke } from './shared.ts';
import type { CharacterDesign, CharacterTheme } from './shared.ts';

const METAL = { light: '#d5dde9', arm: '#9fb0c8', dark: '#4a5670', screen: '#152238' };

/** Lights on the robot's screen: eyes and mouth change shape with the action. */
function face(head: Element, action: string, theme: CharacterTheme): void {
  const light = theme.palette.ai;
  const line = { fill: 'none', stroke: light, 'stroke-width': 7, 'stroke-linecap': 'round' };
  const eyes = el('g', { class: 'blink' }, head);
  for (const x of [-23, 23]) {
    const raised = action === 'think' && x > 0 ? -7 : 0;
    el('circle', { cx: x, cy: -322 + raised, r: action === 'react' ? 15 : 11, fill: light }, eyes);
  }
  if (action === 'talk') el('rect', { x: -22, y: -297, width: 44, height: 15, rx: 7, fill: light, class: 'mouth' }, head);
  else if (action === 'react') el('circle', { cx: 0, cy: -290, r: 11, ...line }, head);
  else if (action === 'think') el('path', { d: 'M -18 -290 L 18 -290', ...line }, head);
  else el('path', { d: 'M -20 -297 Q 0 -278 20 -297', ...line }, head);
}

export const robot: CharacterDesign = {
  sleeve: () => METAL.arm,
  skin: () => METAL.light,
  legs: () => METAL.dark,
  draw(parent, theme) {
    const torso = el('g', {}, parent);
    el('rect', { x: -60, y: -234, width: 120, height: 126, rx: 28, fill: METAL.light, ...stroke(theme) }, torso);
    el('rect', { x: -30, y: -204, width: 60, height: 46, rx: 12, fill: METAL.screen, ...stroke(theme, 4) }, torso);
    el('circle', { cx: 0, cy: -181, r: 11, fill: theme.palette.ai, class: 'glow' }, torso);
    el('rect', { x: -18, y: -250, width: 36, height: 20, fill: METAL.dark, ...stroke(theme, 4) }, torso);
    const head = el('g', {}, parent);
    el('path', { d: 'M 0 -372 L 0 -398', ...stroke(theme, 7) }, head);
    el('circle', { cx: 0, cy: -406, r: 13, fill: theme.palette.ai, ...stroke(theme, 4), class: 'glow' }, head);
    for (const x of [-84, 66]) el('rect', { x, y: -336, width: 18, height: 46, rx: 7, fill: METAL.arm, ...stroke(theme, 5) }, head);
    el('rect', { x: -70, y: -374, width: 140, height: 126, rx: 38, fill: METAL.light, ...stroke(theme) }, head);
    el('rect', { x: -54, y: -354, width: 108, height: 88, rx: 26, fill: METAL.screen, ...stroke(theme, 4) }, head);
    return { head, torso };
  },
  face,
};
