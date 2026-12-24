import { describe, expect, it } from 'vitest';
import { wrapText } from './text.ts';

const measure = (s: string) => s.length * 10;

describe('wrapText', () => {
  it('wraps at spaces', () => {
    expect(wrapText('one two three four', 90, measure)).toEqual(['one two', 'three', 'four']);
  });
  it.each(['a'.repeat(45), 'see https://example.com/a/very/long/path?query=1 now'])('splits long words without losing characters: %s', (text) => {
    const lines = wrapText(text, 100, measure);
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(10);
    expect(lines.join('').replace(/ /g, '')).toBe(text.replace(/ /g, ''));
  });
  it('makes progress even when one character is too wide', () => {
    expect(wrapText('ab', 5, measure)).toEqual(['a', 'b']);
  });
  it('returns no lines for empty text', () => {
    expect(wrapText('  ', 100, measure)).toEqual([]);
  });
});
