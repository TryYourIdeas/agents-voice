// Narrated animation for an article, made by video-engine/.
import { produceVideo } from '../video-engine/produce.ts';
import { readVideoSettings } from '../video-engine/settings.ts';
import type { Chat } from './llm.ts';

export function generateAnimation(
  chat: Chat,
  input: { article: string; outputDir: string; seed: string; env: Record<string, string> },
) {
  return produceVideo({
    chat, post: input.article, outputDir: input.outputDir, seed: input.seed, settings: readVideoSettings(input.env),
  });
}
