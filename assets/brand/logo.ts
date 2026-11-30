// The TryYourIdeas logo: six pieces of a hexagon, centred on (0, 0).
// Shapes and finished colours come from the website's public/logo-animate.svg, without its animation and script.

/** Size of the hexagon, not counting its outline. */
export const LOGO_WIDTH = 200;
export const LOGO_HEIGHT = 173.2;

const PIECE = 'M 0 0 L 75 -43.3 L 100 0 L 75 43.3 Z';
/** One colour per piece, each turned 60 degrees further than the one before. */
const COLOURS = ['#FF00FF', '#FFFF00', '#00FFFF', '#FF00FF', '#FFFF00', '#00FFFF'];

export function drawLogo(parent: Element): void {
  COLOURS.forEach((fill, i) => {
    const piece = parent.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'path');
    const attributes = { d: PIECE, fill, stroke: '#000000', 'stroke-width': '10', 'stroke-linejoin': 'round', transform: `rotate(${i * 60})` };
    for (const [name, value] of Object.entries(attributes)) piece.setAttribute(name, value);
    parent.appendChild(piece);
  });
}
