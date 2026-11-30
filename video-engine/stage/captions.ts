import { clamp } from './motion.ts';
import { wrapText } from './text.ts';

const SENTENCE_END = /(?<=[.!?…。！？])\s+/;

export function splitCaption(narration: string, maxChars: number): string[] {
  return narration.trim().split(SENTENCE_END).flatMap((sentence) => wrapText(sentence, maxChars, (s) => s.length));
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
