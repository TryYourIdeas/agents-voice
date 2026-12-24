// Style selection, image prompt and image for a text.
import fs from 'node:fs';
import path from 'node:path';
import { generateImage as providerImage } from '../image.js';
import { findSkillsByCategory } from '../skills.js';
import type { Chat } from './llm.ts';
import { extractFencedBlock } from './writing.ts';

export type ImageStyle = 'serious' | 'funny';
export interface GeneratedImage { role: string; skillName: string; promptPath: string; files: string[] }
interface Candidate { role: string; name: string; description: string; instructions: string }

const STYLE_ROLES: Record<ImageStyle, string> = { serious: 'image-prompt', funny: 'image-prompt-funny' };

async function selectStyles(chat: Chat, request: string, candidates: Candidate[]): Promise<string[]> {
  const options = candidates.map((c) => `- role: "${c.role}" — ${c.name}: ${c.description}`).join('\n');
  const system =
    'You choose which image-prompt style(s) fit a content request best. Given the raw request below and the ' +
    'list of available styles, respond with ONLY a JSON array of the chosen "role" string(s) from the list ' +
    '(no markdown fences, no commentary). Pick exactly one role in almost all cases; pick more than one only ' +
    'if the request clearly and explicitly asks for multiple distinct visual treatments (e.g. both a serious ' +
    `cover image and a separate funny/meme image).\n\nAvailable styles:\n${options}`;
  const reply = await chat(system, request);

  // A bad or empty selection must not abort a run whose text is already written: fall back to the standard style.
  const fallback = (candidates.find((c) => c.role === STYLE_ROLES.serious) ?? candidates[0]).role;
  let roles: unknown;
  try {
    roles = JSON.parse(extractFencedBlock(reply));
  } catch (err) {
    console.log(`  [image-prompt] could not parse style selection (${(err as Error).message}); raw reply: ${reply.trim()}`);
    return [fallback];
  }
  const valid = new Set(candidates.map((c) => c.role));
  const selected = Array.isArray(roles) ? [...new Set(roles.filter((r) => valid.has(r)))] : [];
  if (selected.length === 0) {
    console.log(`  [image-prompt] no valid style selected (reply: ${reply.trim()}); falling back to ${fallback}`);
    return [fallback];
  }
  return selected;
}

export async function generateImages(
  chat: Chat,
  input: { request: string; sourceText: string; outputDir: string; style?: ImageStyle },
  deps: { generateImage: (prompt: string, dir: string, opts: { filePrefix: string }) => Promise<string[]> } =
    { generateImage: providerImage },
): Promise<GeneratedImage[]> {
  const candidates: Candidate[] = findSkillsByCategory('image-prompt');
  let roles: string[];
  if (input.style) {
    roles = [STYLE_ROLES[input.style]];
  } else {
    console.log('Selecting image prompt style...');
    roles = await selectStyles(chat, input.request, candidates);
  }

  const images: GeneratedImage[] = [];
  for (const role of roles) {
    const skill = candidates.find((c) => c.role === role);
    if (!skill) throw new Error(`No image-prompt skill with role: ${role}`);

    console.log(`Building image prompt (${skill.name})...`);
    const prompt = extractFencedBlock(await chat(skill.instructions, input.sourceText));
    const suffix = role === STYLE_ROLES.serious ? '' : `-${role.replace(/^image-prompt-/, '')}`;
    const promptPath = path.join(input.outputDir, `image-prompt${suffix}.txt`);
    fs.writeFileSync(promptPath, `${prompt}\n`);

    console.log(`Generating image (${skill.name})...`);
    const files = await deps.generateImage(prompt, input.outputDir, { filePrefix: `image${suffix}` });
    images.push({ role, skillName: skill.name, promptPath, files });
  }
  return images;
}

export async function selectFeaturedImage(
  chat: Chat, text: string, images: GeneratedImage[], kind: 'article' | 'tip',
): Promise<GeneratedImage> {
  if (images.length === 1) return images[0];
  const options = images.map((i) => `- "${i.role}" (from the ${i.skillName} style)`).join('\n');
  const system =
    `Given the ${kind} text below and the following image variants generated for it, choose which single one ` +
    `should be the featured image, based on which best fits the ${kind}'s tone and content. Respond ` +
    `with ONLY the chosen role string, exactly as written, nothing else.\n\nVariants:\n${options}`;
  const choice = (await chat(system, text)).trim().replace(/^["']|["']$/g, '');
  return images.find((i) => i.role === choice) ?? images[0];
}
