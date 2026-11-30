import { describe, expect, it } from 'vitest';
import { loadVideoConfig } from '../config.ts';
import { cameraAt } from './camera.ts';

const { moves } = loadVideoConfig().camera;
const frames = [{ width: 1080, height: 1920 }, { width: 1920, height: 1080 }];

describe('cameraAt', () => {
  it('starts and ends at the configured scales', () => {
    for (const move of Object.values(moves)) {
      expect(cameraAt(move, 0, frames[0]).scale).toBeCloseTo(move.scaleFrom);
      expect(cameraAt(move, 1, frames[0]).scale).toBeCloseTo(move.scaleTo);
    }
  });

  it('never shows anything outside the frame', () => {
    for (const frame of frames) {
      const { width: w, height: h } = frame;
      const targets = [undefined, { x: 0, y: 0 }, { x: w, y: 0 }, { x: 0, y: h }, { x: w, y: h }];
      for (const [name, move] of Object.entries(moves)) for (const target of targets) for (let i = 0; i <= 10; i++) {
        const { scale, cx, cy } = cameraAt(move, i / 10, frame, target);
        expect(cx - w / (2 * scale), name).toBeGreaterThanOrEqual(-1e-6);
        expect(cx + w / (2 * scale), name).toBeLessThanOrEqual(w + 1e-6);
        expect(cy - h / (2 * scale), name).toBeGreaterThanOrEqual(-1e-6);
        expect(cy + h / (2 * scale), name).toBeLessThanOrEqual(h + 1e-6);
      }
    }
  });

  it('pans from one side to the other', () => {
    expect(cameraAt(moves.pan, 0, frames[0]).cx).toBeLessThan(540);
    expect(cameraAt(moves.pan, 1, frames[0]).cx).toBeGreaterThan(540);
  });

  it('follows toward the target, and reveals away from it', () => {
    const target = { x: 900, y: 1600 };
    expect(cameraAt(moves.follow, 1, frames[0], target).cx).toBeGreaterThan(cameraAt(moves.follow, 0, frames[0], target).cx);
    expect(cameraAt(moves.reveal, 0, frames[0], target).cx).toBeGreaterThan(540);
    expect(cameraAt(moves.reveal, 1, frames[0], target).cx).toBeCloseTo(540);
  });

  it('keeps hold still', () => {
    expect(cameraAt(moves.hold, 0.7, frames[0])).toEqual({ scale: 1, cx: 540, cy: 960 });
  });
});
