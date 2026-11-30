import { describe, expect, it } from 'vitest';
import { ease, seededRandom } from './motion.ts';

describe('ease', () => {
  it.each(['linear', 'inOutCubic', 'outCubic', 'outBack'] as const)('%s starts at 0, ends at 1 and clamps', (name) => {
    expect(ease(name, 0)).toBeCloseTo(0);
    expect(ease(name, 1)).toBeCloseTo(1);
    expect(ease(name, -3)).toBeCloseTo(0);
    expect(ease(name, 4)).toBeCloseTo(1);
  });
  it('eases in and out', () => {
    expect(ease('inOutCubic', 0.25)).toBeLessThan(0.25);
    expect(ease('inOutCubic', 0.75)).toBeGreaterThan(0.75);
  });
});

describe('seededRandom', () => {
  it('repeats for a seed and differs between seeds', () => {
    const take = (seed: number) => { const r = seededRandom(seed); return [r(), r(), r()]; };
    expect(take(7)).toEqual(take(7));
    expect(take(7)).not.toEqual(take(8));
    for (const value of take(7)) expect(value >= 0 && value < 1).toBe(true);
  });
});
