import { describe, expect, it } from 'vitest';
import { captionAt, splitCaption } from './captions.ts';

const text = 'A model reads every message it receives. It cannot tell which words are orders, and that is the whole problem with trusting it blindly.';

describe('splitCaption', () => {
  it('keeps all the words, within the limit', () => {
    const phrases = splitCaption(text, 42);
    expect(phrases.join(' ')).toBe(text);
    for (const phrase of phrases) expect(phrase.length).toBeLessThanOrEqual(42);
  });
  it('ends a phrase at the end of a sentence', () => {
    expect(splitCaption(text, 42)[0]).toBe('A model reads every message it receives.');
  });
  it('splits a single word longer than the limit, and text without spaces', () => {
    for (const source of ['x'.repeat(100), '人工智能安全'.repeat(20)]) {
      const phrases = splitCaption(source, 42);
      expect(phrases.join('')).toBe(source);
      for (const phrase of phrases) expect(phrase.length).toBeLessThanOrEqual(42);
    }
  });
});

describe('captionAt', () => {
  const phrases = ['a'.repeat(10), 'b'.repeat(30)];
  it('shares the time in proportion to length', () => {
    expect(captionAt(phrases, 999, 4000)).toBe(phrases[0]);
    expect(captionAt(phrases, 1001, 4000)).toBe(phrases[1]);
  });
  it('holds the first and last phrases outside the voice', () => {
    expect(captionAt(phrases, -100, 4000)).toBe(phrases[0]);
    expect(captionAt(phrases, 9000, 4000)).toBe(phrases[1]);
  });
  it('shows nothing when there is no phrase', () => {
    expect(captionAt([], 0, 4000)).toBe('');
  });
});
