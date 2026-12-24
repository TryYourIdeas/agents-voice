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
  /** `floor` and `ceiling` bound the screen lines the drawing may reach: captions lie below, the brand above. */
  frame: { width: number; height: number; floor?: number; ceiling?: number },
  target?: { x: number; y: number },
  keep?: { x: number; y: number; width: number; height: number },
): CameraView {
  const p = ease(move.easing, progress);
  const floor = frame.floor ?? frame.height;
  const ceiling = frame.ceiling ?? 0;
  const drawingBottom = keep ? Math.min(floor, keep.y + keep.height) : 0;
  // Never zoom so far that the drawing no longer fits.
  const limit = keep ? Math.max(1, Math.min(frame.width / keep.width, (floor - ceiling) / (drawingBottom - keep.y))) : Infinity;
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
  let [minX, maxX] = [halfWidth, frame.width - halfWidth];
  let [minY, maxY] = [halfHeight, frame.height - halfHeight];
  if (keep) {
    minX = Math.max(minX, keep.x + keep.width - halfWidth);
    maxX = Math.min(maxX, keep.x + halfWidth);
    // The lowest part of the drawing must stay on screen above the floor.
    minY = Math.max(minY, drawingBottom - (floor - frame.height / 2) / scale);
    maxY = Math.min(maxY, keep.y + (frame.height / 2 - ceiling) / scale);
  }
  return { scale, cx: clamp(cx, minX, maxX), cy: clamp(cy, minY, maxY) };
}
