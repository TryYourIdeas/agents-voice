// What every character shares: the theme it is drawn with, small SVG helpers, gestures and looping motion.
// This folder imports nothing from outside itself, so it can be copied into another animation.
const NS = 'http://www.w3.org/2000/svg';

/** The colours and timings the characters need. Any object with at least these works. */
export interface CharacterTheme {
  palette: { outline: string; ink: string; skin: string; person: string; muted: string; ai: string };
  motion: { appearMs: number; bobMs: number; blinkMs: number };
}

export const DEFAULT_THEME: CharacterTheme = {
  palette: { outline: '#08111f', ink: '#14213d', skin: '#e8b08a', person: '#6c8cff', muted: '#8fa3c4', ai: '#8ecae6' },
  motion: { appearMs: 450, bobMs: 2400, blinkMs: 3600 },
};

/** Characters are drawn in a box 200 wide and about 400 tall, with the feet at (0, 0). */
export const CHARACTER_HEIGHT = 400;

export interface CharacterDesign {
  sleeve(theme: CharacterTheme): string;
  skin(theme: CharacterTheme): string;
  legs(theme: CharacterTheme): string;
  /** Draws torso and head, returning both. */
  draw(parent: Element, theme: CharacterTheme): { head: SVGGElement; torso: SVGGElement };
  /** Draws the face on the head for an action. */
  face(head: Element, action: string, theme: CharacterTheme): void;
}

export function el<K extends keyof SVGElementTagNameMap>(name: K, attrs: Record<string, string | number>, parent: Element): SVGElementTagNameMap[K] {
  const node = document.createElementNS(NS, name) as SVGElementTagNameMap[K];
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  parent.appendChild(node);
  return node;
}

export const stroke = (theme: CharacterTheme, width = 6) => ({ stroke: theme.palette.outline, 'stroke-width': width, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' });

/** An arm is a thick outlined line ending in a hand; the path decides the gesture. */
export function arm(parent: Element, d: string, hand: [number, number], sleeve: string, skin: string, theme: CharacterTheme): void {
  el('path', { d, fill: 'none', stroke: theme.palette.outline, 'stroke-width': 34, 'stroke-linecap': 'round' }, parent);
  el('path', { d, fill: 'none', stroke: sleeve, 'stroke-width': 22, 'stroke-linecap': 'round' }, parent);
  el('circle', { cx: hand[0], cy: hand[1], r: 17, fill: skin, ...stroke(theme, 5) }, parent);
}

type Gesture = (side: 1 | -1) => { d: string; hand: [number, number] };
const rest: Gesture = (side) => ({ d: `M ${side * 52} -226 Q ${side * 84} -180 ${side * 76} -128`, hand: [side * 76, -124] });

/** `facing` is the side of the stage centre: gestures point that way. */
export const ACTION_ARMS: Record<string, (facing: 1 | -1) => [ReturnType<Gesture>, ReturnType<Gesture>]> = {
  idle: (f) => [rest(f), rest(-f as 1 | -1)],
  talk: (f) => [{ d: `M ${f * 52} -226 Q ${f * 100} -180 ${f * 108} -214`, hand: [f * 110, -220] }, rest(-f as 1 | -1)],
  point: (f) => [{ d: `M ${f * 52} -226 Q ${f * 100} -250 ${f * 136} -306`, hand: [f * 140, -312] }, rest(-f as 1 | -1)],
  think: (f) => [{ d: `M ${f * 52} -226 Q ${f * 96} -186 ${f * 36} -250`, hand: [f * 30, -256] }, rest(-f as 1 | -1)],
  react: (f) => [
    { d: `M ${f * 52} -226 Q ${f * 106} -226 ${f * 104} -290`, hand: [f * 104, -296] },
    { d: `M ${-f * 52} -226 Q ${-f * 106} -226 ${-f * 104} -290`, hand: [-f * 104, -296] },
  ],
};

/** Looping motion. The stage pauses these and positions them from the frame time. */
export function characterCss(theme: CharacterTheme): string {
  const { bobMs, blinkMs, appearMs } = theme.motion;
  return `
    .breathe { animation: breathe ${bobMs}ms ease-in-out infinite; }
    @keyframes breathe { 50% { transform: translateY(-7px); } }
    .blink { animation: blink ${blinkMs}ms linear infinite; transform-box: fill-box; transform-origin: center; }
    @keyframes blink { 0%, 92%, 100% { transform: scaleY(1); } 96% { transform: scaleY(0.1); } }
    .mouth { animation: mouth 330ms ease-in-out infinite alternate; transform-box: fill-box; transform-origin: center; }
    @keyframes mouth { from { transform: scaleY(0.25); } to { transform: scaleY(1.15); } }
    .react { animation: react ${appearMs * 1.4}ms ease-out 1 both; }
    @keyframes react { 0% { transform: translateY(0); } 40% { transform: translateY(-34px); } 100% { transform: translateY(0); } }
    .glow { animation: glow ${bobMs}ms ease-in-out infinite; }
    @keyframes glow { 50% { opacity: 0.45; } }
  `;
}
