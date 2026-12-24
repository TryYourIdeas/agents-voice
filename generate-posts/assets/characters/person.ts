// The human in the story: "you", or anyone else. See characters.json for the description.
import { el, stroke } from './shared.ts';
import type { CharacterDesign, CharacterTheme } from './shared.ts';

function face(head: Element, action: string, theme: CharacterTheme): void {
  const eyeColor = theme.palette.ink;
  const eyes = el('g', { class: 'blink' }, head);
  const radius = action === 'react' ? 11 : 7.5;
  for (const x of [-21, 21]) {
    el('circle', { cx: x, cy: -312, r: radius, fill: eyeColor }, eyes);
    el('circle', { cx: x + 2.5, cy: -315, r: 2.5, fill: '#ffffff' }, eyes);
    const lift = action === 'react' ? -16 : action === 'think' && x > 0 ? -12 : 0;
    el('path', { d: `M ${x - 12} ${-330 + lift} Q ${x} ${-336 + lift} ${x + 12} ${-330 + lift}`, fill: 'none', ...stroke(theme, 5) }, head);
  }
  if (action === 'talk') el('ellipse', { cx: 0, cy: -280, rx: 15, ry: 10, fill: '#7a2e2e', class: 'mouth' }, head);
  else if (action === 'react') el('ellipse', { cx: 0, cy: -279, rx: 12, ry: 15, fill: '#7a2e2e' }, head);
  else if (action === 'think') el('path', { d: 'M -12 -278 Q 2 -284 16 -280', fill: 'none', ...stroke(theme, 5) }, head);
  else el('path', { d: 'M -17 -283 Q 0 -268 17 -283', fill: 'none', ...stroke(theme, 5) }, head);
}

export const person: CharacterDesign = {
  sleeve: (t) => t.palette.person,
  skin: (t) => t.palette.skin,
  legs: (t) => t.palette.ink,
  draw(parent, theme) {
    const torso = el('g', {}, parent);
    el('path', { d: 'M -62 -110 L -56 -218 Q -52 -250 0 -250 Q 52 -250 56 -218 L 62 -110 Z', fill: theme.palette.person, ...stroke(theme) }, torso);
    const head = el('g', {}, parent);
    el('circle', { cx: 0, cy: -310, r: 62, fill: theme.palette.skin, ...stroke(theme) }, head);
    el('path', { d: 'M -64 -312 Q -72 -388 4 -382 Q 72 -378 64 -308 Q 40 -352 -6 -346 Q -44 -342 -64 -312 Z', fill: '#4a2f23', ...stroke(theme, 5) }, head);
    return { head, torso };
  },
  face,
};
