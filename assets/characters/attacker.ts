// The antagonist. See characters.json for the description.
import { el, stroke } from './shared.ts';
import type { CharacterDesign, CharacterTheme } from './shared.ts';

const HOODIE = '#4a3a5e';
const ZIP = '#ef476f';

function face(head: Element, action: string, theme: CharacterTheme): void {
  const eyes = el('g', { class: 'blink' }, head);
  for (const x of [-20, 20]) {
    el('ellipse', { cx: x, cy: -307, rx: 8, ry: action === 'react' ? 10 : 5, fill: theme.palette.ink }, eyes);
    // Brows slant down toward the nose.
    const outer = x < 0 ? -34 : 34;
    el('path', { d: `M ${outer} -330 L ${x < 0 ? -8 : 8} -318`, fill: 'none', ...stroke(theme, 6) }, head);
  }
  if (action === 'talk') el('ellipse', { cx: 0, cy: -279, rx: 14, ry: 9, fill: '#7a2e2e', class: 'mouth' }, head);
  else if (action === 'react') el('ellipse', { cx: 0, cy: -278, rx: 11, ry: 13, fill: '#7a2e2e' }, head);
  else if (action === 'think') el('path', { d: 'M -13 -279 L 15 -279', fill: 'none', ...stroke(theme, 5) }, head);
  else el('path', { d: 'M -17 -280 Q 4 -270 19 -288', fill: 'none', ...stroke(theme, 5) }, head);
}

export const attacker: CharacterDesign = {
  sleeve: () => HOODIE,
  skin: (t) => t.palette.skin,
  legs: () => '#1d1830',
  draw(parent, theme) {
    const torso = el('g', {}, parent);
    el('path', { d: 'M -62 -110 L -56 -218 Q -52 -250 0 -250 Q 52 -250 56 -218 L 62 -110 Z', fill: HOODIE, ...stroke(theme) }, torso);
    el('path', { d: 'M 0 -238 L 0 -112', stroke: ZIP, 'stroke-width': 7 }, torso);
    const head = el('g', {}, parent);
    el('path', { d: 'M -78 -252 Q -96 -398 0 -398 Q 96 -398 78 -252 Z', fill: HOODIE, ...stroke(theme) }, head);
    el('ellipse', { cx: 0, cy: -302, rx: 50, ry: 55, fill: theme.palette.skin, ...stroke(theme, 5) }, head);
    el('path', { d: 'M -52 -318 Q -34 -372 0 -366 Q 34 -372 52 -318 Q 0 -352 -52 -318 Z', fill: '#2b2138' }, head);
    return { head, torso };
  },
  face,
};
