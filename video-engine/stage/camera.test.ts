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

  it('never crops the drawing, whatever the move or target', () => {
    for (const frame of frames) {
      const { width: w, height: h } = frame;
      const keep = { x: w * 0.08, y: h * 0.07, width: w * 0.84, height: h * 0.7 };
      const targets = [undefined, { x: keep.x, y: keep.y }, { x: keep.x + keep.width, y: keep.y + keep.height }];
      for (const [name, move] of Object.entries(moves)) for (const target of targets) for (let i = 0; i <= 10; i++) {
        const { scale, cx, cy } = cameraAt(move, i / 10, frame, target, keep);
        expect(cx - w / (2 * scale), name).toBeLessThanOrEqual(keep.x + 1e-6);
        expect(cx + w / (2 * scale), name).toBeGreaterThanOrEqual(keep.x + keep.width - 1e-6);
        expect(cy - h / (2 * scale), name).toBeLessThanOrEqual(keep.y + 1e-6);
        expect(cy + h / (2 * scale), name).toBeGreaterThanOrEqual(keep.y + keep.height - 1e-6);
        expect(cx - w / (2 * scale)).toBeGreaterThanOrEqual(-1e-6);
        expect(cx + w / (2 * scale)).toBeLessThanOrEqual(w + 1e-6);
      }
    }
  });

  it('never moves the drawing down into the caption area', () => {
    for (const { width, height } of frames) {
      const floor = height * 0.785;
      const keep = { x: width * 0.08, y: height * 0.07, width: width * 0.84, height: height * 0.7 };
      const targets = [undefined, { x: width / 2, y: keep.y }, { x: width / 2, y: keep.y + keep.height }];
      for (const [name, move] of Object.entries(moves)) for (const target of targets) for (let i = 0; i <= 10; i++) {
        const { scale, cy } = cameraAt(move, i / 10, { width, height, floor }, target, keep);
        const onScreen = (y: number) => (y - cy) * scale + height / 2;
        expect(onScreen(keep.y + keep.height), name).toBeLessThanOrEqual(floor + 1e-6);
        expect(onScreen(keep.y), name).toBeGreaterThanOrEqual(-1e-6);
        expect(cy + height / (2 * scale), name).toBeLessThanOrEqual(height + 1e-6);
        expect(cy - height / (2 * scale), name).toBeGreaterThanOrEqual(-1e-6);
      }
    }
  });

  it('still zooms when the drawing leaves room', () => {
    const keep = { x: 300, y: 500, width: 400, height: 600 };
    expect(cameraAt(moves['push-in'], 1, frames[0], undefined, keep).scale).toBeCloseTo(moves['push-in'].scaleTo);
  });

  it('keeps hold still', () => {
    expect(cameraAt(moves.hold, 0.7, frames[0])).toEqual({ scale: 1, cx: 540, cy: 960 });
  });
});
