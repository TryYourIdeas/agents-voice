import { drawIcon } from '../icons.ts';
import { clamp, ease, lerp } from '../motion.ts';
import { el, textBlock } from '../svg.ts';
import { namedPicture } from './common.ts';
import type { SceneDrawing, Target } from './index.ts';

interface Content {
  asset: string;
  assetIcon: string;
  attacks: { id: string; label: string; icon: string }[];
  outcome: 'blocked' | 'breached';
}

const FLIGHT = 0.3;

export const shieldAttack: SceneDrawing = ({ layer, area, unit, style }, content) => {
  const c = content as unknown as Content;
  const { palette, fontSizes, fontFamily: family, strokeWidth } = style;
  const breached = c.outcome === 'breached';
  const vertical = area.height > area.width * 0.75;
  const count = c.attacks.length;

  // Attacks come from above in a tall area, and from the left in a wide one.
  const lane = vertical ? area.width / 3 : area.height / 3;
  const badgeW = vertical ? lane * 0.92 : area.width * 0.2;
  const badgeH = vertical ? Math.min(area.height * 0.19, 300 * unit) : lane * 0.94;
  const shieldAt = vertical ? area.y + area.height * 0.4 : area.x + area.width * 0.46;
  const centre = vertical ? area.x + area.width / 2 : area.y + area.height / 2;
  const asset = vertical
    ? { x: centre, y: area.y + area.height * 0.81, width: area.width * 0.56, height: area.height * 0.34 }
    : { x: area.x + area.width * 0.83, y: centre, width: area.width * 0.26, height: area.height * 0.7 };

  const assetGroup = el('g', {}, layer);
  namedPicture(assetGroup, { icon: c.assetIcon, label: c.asset, ...asset, unit, style });

  const reach = vertical ? area.width * 0.44 : area.height * 0.46;
  const bulge = 60 * unit;
  const arc = vertical
    ? `M ${centre - reach} ${shieldAt + bulge / 2} Q ${centre} ${shieldAt - bulge} ${centre + reach} ${shieldAt + bulge / 2}`
    : `M ${shieldAt + bulge / 2} ${centre - reach} Q ${shieldAt - bulge} ${centre} ${shieldAt + bulge / 2} ${centre + reach}`;
  const shield = el('path', { d: arc, 'data-shield': '', fill: 'none', stroke: palette.good, 'stroke-width': 22 * unit, 'stroke-linecap': 'round' }, layer);

  const crack = el('path', {
    d: vertical
      ? `M ${centre - 40 * unit} ${shieldAt - 60 * unit} l 34 ${40 * unit} l ${-30 * unit} ${22 * unit} l ${48 * unit} ${46 * unit}`
      : `M ${shieldAt - 60 * unit} ${centre - 40 * unit} l ${40 * unit} ${34 * unit} l ${22 * unit} ${-30 * unit} l ${46 * unit} ${48 * unit}`,
    fill: 'none', stroke: palette.bad, 'stroke-width': strokeWidth * 1.8 * unit, 'stroke-linejoin': 'round',
  }, layer);

  const targets = new Map<string, Target>();
  const attacks = c.attacks.map((attack, i) => {
    const across = centre + (i - (count - 1) / 2) * lane;
    // Where the badge comes to rest: just short of the shield, or just past it.
    const stop = (vertical ? badgeH : badgeW) / 2 + 66 * unit;
    const endAlong = breached
      ? (vertical ? asset.y - asset.height / 2 - badgeH / 2 - 6 * unit : asset.x - asset.width / 2 - badgeW / 2 - 6 * unit)
      : shieldAt - stop;
    const startAlong = vertical ? area.y + badgeH / 2 : area.x + badgeW / 2;
    const at = (along: number) => (vertical ? { x: across, y: along } : { x: along, y: across });
    const group = el('g', { 'data-id': attack.id }, layer);
    const inner = el('g', {}, group);
    const home = at(endAlong);
    // Drawn at its resting place; the flight is an offset from there.
    const picture = Math.min(badgeH * 0.58, badgeW * 0.8);
    drawIcon(inner, attack.icon, home.x, home.y - badgeH / 2 + picture / 2, picture, style);
    const nameH = badgeH - picture - 6 * unit;
    el('rect', { x: home.x - badgeW / 2, y: home.y + badgeH / 2 - nameH, width: badgeW, height: nameH, rx: Math.min(style.cornerRadius * unit, nameH / 2), fill: palette.bad }, inner);
    textBlock(inner, { text: attack.label, x: home.x, y: home.y + badgeH / 2 - nameH / 2, maxWidth: badgeW * 0.9, maxHeight: nameH * 0.9, size: fontSizes.body * unit, family, color: palette.textOnDark, weight: 700 });
    targets.set(attack.id, { element: group, x: home.x, y: home.y });
    const from = at(startAlong);
    return { inner, dx: from.x - home.x, dy: from.y - home.y, turn: 0.06 + (i * 0.5) / count };
  });

  return {
    targets,
    update({ progress, localMs }) {
      let impact = 0;
      for (const attack of attacks) {
        const p = clamp((progress - attack.turn) / FLIGHT, 0, 1);
        const travel = ease('inOutCubic', p);
        attack.inner.setAttribute('transform', `translate(${lerp(attack.dx, 0, travel)} ${lerp(attack.dy, 0, travel)})`);
        attack.inner.setAttribute('opacity', String(ease('outCubic', (progress - attack.turn) / 0.08)));
        const since = progress - attack.turn - FLIGHT * 0.8;
        if (since > 0) impact = Math.max(impact, Math.max(0, 1 - since / 0.16));
      }
      const hit = breached && progress > 0.06 + FLIGHT;
      shield.setAttribute('stroke', hit ? palette.bad : palette.good);
      shield.setAttribute('stroke-width', String((22 + impact * 20) * unit));
      shield.setAttribute('opacity', String(0.75 + 0.25 * Math.sin(localMs / 260)));
      crack.setAttribute('opacity', hit ? '1' : '0');
      const shake = hit ? impact * 14 * unit * Math.sin(localMs / 35) : 0;
      assetGroup.setAttribute('transform', `translate(${shake} 0)`);
      assetGroup.style.filter = hit ? `drop-shadow(0 0 ${24 * unit}px ${palette.bad})` : '';
    },
  };
};
