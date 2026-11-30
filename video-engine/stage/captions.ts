import { clamp } from './motion.ts';
import { wrapText } from './text.ts';

const SENTENCE_END = /(?<=[.!?…。！？])\s+/;

const length = (s: string) => s.length;

/** Splits into as few phrases as the limit allows, of similar length so no word is left on its own. */
function balance(sentence: string, maxChars: number): string[] {
  let best = wrapText(sentence, maxChars, length);
  for (let limit = maxChars - 1; limit > 0; limit--) {
    const lines = wrapText(sentence, limit, length);
    if (lines.length > best.length) break;
    best = lines;
  }
  return best;
}

export function splitCaption(narration: string, maxChars: number): string[] {
  return narration.trim().split(SENTENCE_END).flatMap((sentence) => balance(sentence, maxChars));
}

/** Each phrase is shown for a share of the voice proportional to its length. */
export function captionAt(phrases: string[], msIntoVoice: number, audioMs: number): string {
  const total = phrases.reduce((sum, phrase) => sum + phrase.length, 0);
  const position = clamp(msIntoVoice / audioMs, 0, 1) * total;
  let end = 0;
  for (const phrase of phrases) {
    end += phrase.length;
    if (position < end) return phrase;
  }
  return phrases.at(-1) ?? '';
}
