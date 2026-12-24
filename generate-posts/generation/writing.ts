// Steps that every written item uses.
import { findSkillByRole } from '../skills.js';
import type { Chat } from './llm.ts';

export interface Chats { plain: Chat; tools: Chat }

export function extractFencedBlock(text: string): string {
  const match = text.match(/```[a-zA-Z]*\n([\s\S]*?)```/);
  return match ? match[1].trim() : text.trim();
}

export function improvePrompt(chat: Chat, rawPrompt: string, item: 'post' | 'tip'): Promise<string> {
  const skill = findSkillByRole('prompt-improver');
  const system =
    `${skill.instructions}\n\n` +
    'You are running in a fully automated, non-interactive pipeline: there is no user available to answer ' +
    'clarifying questions and no research tools are available. Skip the question-asking phases entirely. ' +
    'Instead, resolve any ambiguity yourself with explicit, reasonable assumptions, and respond with ONLY the ' +
    `final, improved, execution-ready prompt describing the ${item} to write. No phase headers, no meta-commentary.`;
  return chat(system, rawPrompt);
}

export function humanize(chat: Chat, text: string): Promise<string> {
  const skill = findSkillByRole('humanizer');
  const system =
    `${skill.instructions}\n\n` +
    'Invocation mode: Embedded mode. Output only the final rewritten text, nothing else.';
  return chat(system, text);
}

export async function askForTitle(chat: Chat, system: string, text: string, what: string) {
  const reply = await chat(system, text);
  let parsed: { title?: unknown; description?: unknown };
  try {
    parsed = JSON.parse(extractFencedBlock(reply));
  } catch (err) {
    throw new Error(`Failed to parse ${what.toLowerCase()} metadata JSON: ${(err as Error).message}\nRaw reply: ${reply}`);
  }
  if (!parsed.title) throw new Error(`${what} metadata missing title: ${JSON.stringify(parsed)}`);
  return {
    title: String(parsed.title).trim(),
    description: parsed.description ? String(parsed.description).trim() : undefined,
  };
}
