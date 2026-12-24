// Video prompt and short clip for a text.
import fs from 'node:fs';
import path from 'node:path';
import { findSkillByRole } from '../skills.js';
import { generateVideo as providerVideo } from '../video.js';
import type { Chat } from './llm.ts';
import { extractFencedBlock } from './writing.ts';

const DEFAULT_SECONDS = 10;
const clampSeconds = (duration?: number) => Math.min(10, Math.max(2, Math.round(Number(duration) || DEFAULT_SECONDS)));

export async function generateClip(
  chat: Chat,
  input: { sourceText: string; outputDir: string; duration?: number },
  deps: { generateVideo: (prompt: string, dir: string, opts: { duration: number }) => Promise<string[]> } =
    { generateVideo: providerVideo },
) {
  const duration = clampSeconds(input.duration);
  const skill = findSkillByRole('video-prompt');
  const system =
    `${skill.instructions}\n\n` +
    'You are running in a fully automated, non-interactive pipeline: there is no user available to answer ' +
    'clarifying questions. Resolve any ambiguity yourself with explicit, reasonable assumptions, and respond ' +
    `with ONLY the final video prompt paragraph, ready to paste into a video generator, targeting a ` +
    `${duration}-second 16:9 clip. No concept sentence, no headers, no alternatives, no meta-commentary.`;

  console.log('Building video prompt...');
  const prompt = extractFencedBlock(await chat(system, input.sourceText));
  const promptPath = path.join(input.outputDir, 'video-prompt.txt');
  fs.writeFileSync(promptPath, `${prompt}\n`);

  console.log('Generating video...');
  const files = await deps.generateVideo(prompt, input.outputDir, { duration });
  return { promptPath, files };
}
