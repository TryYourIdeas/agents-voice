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
  keep?: { x: number; y: number; width: number; height: number },
): CameraView {
  const p = ease(move.easing, progress);
  // Never zoom so far that the drawing no longer fits.
  const limit = keep ? Math.max(1, Math.min(frame.width / keep.width, frame.height / keep.height)) : Infinity;
  const scale = Math.min(lerp(move.scaleFrom, move.scaleTo, p), limit);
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
  // The view stays inside the frame and, when given, around the whole drawing.
  const within = (value: number, half: number, size: number, box?: [number, number]) => {
    const [from, to] = box ?? [size, 0];
    return clamp(value, Math.max(half, to - half), Math.min(size - half, from + half));
  };
  return {
    scale,
    cx: within(cx, halfWidth, frame.width, keep && [keep.x, keep.x + keep.width]),
    cy: within(cy, halfHeight, frame.height, keep && [keep.y, keep.y + keep.height]),
  };
}
