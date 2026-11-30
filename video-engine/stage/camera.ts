import { clamp, ease, lerp } from './motion.ts';
import type { CameraMove } from '../types.ts';

export interface CameraView {
  scale: number;
  /** Point of the stage shown at the middle of the frame. */
  cx: number;
  cy: number;
}

export function cameraAt(
  move: CameraMove,
  progress: number,
  frame: { width: number; height: number },
  target?: { x: number; y: number },
): CameraView {
  const p = ease(move.easing, progress);
  const scale = lerp(move.scaleFrom, move.scaleTo, p);
  const halfWidth = frame.width / (2 * scale);
  const halfHeight = frame.height / (2 * scale);
  let cx = frame.width / 2 + lerp(move.xFrom, move.xTo, p) * (frame.width / 2 - halfWidth);
  let cy = frame.height / 2;
  if (target) {
    // A move that zooms out starts on its target and widens; the others travel toward it.
    const weight = move.scaleTo < move.scaleFrom ? 1 - p : p;
    cx = lerp(cx, target.x, weight);
    cy = lerp(cy, target.y, weight);
  }
  return {
    scale,
    cx: clamp(cx, halfWidth, frame.width - halfWidth),
    cy: clamp(cy, halfHeight, frame.height - halfHeight),
  };
}
