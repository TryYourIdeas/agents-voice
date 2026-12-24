import { findSkillByRole } from '../skills.js';
import { generateValidated, renderTemplate } from './llm.ts';
import { ID_PATTERN, isObject, isText } from './validation.ts';
import type { ChatFn, NarrativeRules, ScriptBeat, Validation, VideoConfig, VideoScript } from './types.ts';

const countWords = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

export function validateScript(value: unknown, rules: NarrativeRules): Validation<VideoScript> {
  if (!isObject(value)) return { errors: ['The script must be a JSON object'] };
  const errors: string[] = [];
  if (!isText(value.title)) errors.push('title must be non-empty text');
  if (!Array.isArray(value.beats) || value.beats.length === 0) {
    return { errors: [...errors, 'beats must be a non-empty list'] };
  }

  const ids = new Set<string>();
  const counts = new Map<string, number>();
  const order = rules.roles.map((r) => r.id);
  let position = 0;
  let totalWords = 0;

  value.beats.forEach((beat: unknown, index: number) => {
    const where = `beat ${index + 1}`;
    if (!isObject(beat)) {
      errors.push(`${where} must be an object`);
      return;
    }
    for (const field of ['id', 'role', 'narration', 'visualIntent']) {
      if (!isText(beat[field])) errors.push(`${where}: ${field} must be non-empty text`);
    }
    const { id, role, narration } = beat;
    if (isText(id)) {
      // Ids become narration file names.
      if (!ID_PATTERN.test(id)) errors.push(`${where}: id "${id}" may use only a-z, 0-9 and -`);
      if (ids.has(id)) errors.push(`${where}: duplicate id "${id}"`);
      ids.add(id);
    }
    if (isText(role)) {
      const roleIndex = order.indexOf(role);
      if (roleIndex === -1) errors.push(`${where}: unknown role "${role}"`);
      else {
        if (roleIndex < position) errors.push(`${where}: role "${role}" is out of order; the order is ${order.join(', ')}`);
        position = Math.max(position, roleIndex);
        counts.set(role, (counts.get(role) ?? 0) + 1);
      }
    }
    if (isText(narration)) {
      const count = countWords(narration);
      totalWords += count;
      if (count > rules.maxBeatWords) errors.push(`${where}: narration has ${count} words; the limit is ${rules.maxBeatWords}`);
    }
  });

  for (const role of rules.roles) {
    const count = counts.get(role.id) ?? 0;
    if (count === 0) errors.push(`missing role "${role.id}"`);
    if (count > role.maxRepeat) errors.push(`role "${role.id}" is used ${count} times, at most ${role.maxRepeat}`);
  }
  const { min, max } = rules.totalWords;
  if (totalWords < min || totalWords > max) errors.push(`narration has ${totalWords} words in total; it must have ${min} to ${max}`);

  if (errors.length) return { errors };
  const beats = (value.beats as ScriptBeat[]).map(({ id, role, narration, visualIntent }) => ({ id, role, narration, visualIntent }));
  return { value: { title: value.title as string, beats }, errors };
}

export function generateScript(chat: ChatFn, post: string, config: VideoConfig): Promise<VideoScript> {
  const skill = findSkillByRole('video-script');
  return generateValidated({
    step: 'video script',
    chat,
    system: renderTemplate(skill.instructions, { NARRATIVE_RULES: JSON.stringify(config.narrative, null, 2) }),
    user: `Write the narration script for a video about this post:\n\n${post}`,
    validate: (value) => validateScript(value, config.narrative),
  });
}
