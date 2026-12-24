import { findSkillByRole } from '../skills.js';
import { generateValidated, renderTemplate } from './llm.ts';
import { ID_PATTERN, isObject, isText } from './validation.ts';
import type { Catalogue, ChatFn, Field, NarratedBeat, Storyboard, StoryboardBeat, Validation, VideoConfig } from './types.ts';

const MAX_SAME_SCENE_IN_A_ROW = 2;
const MIN_SCENE_TYPES = 3;
/** Videos shorter than this need not show several kinds of scene. */
const BEATS_NEEDING_VARIETY = 5;

/** Rules that stop a video from looking like the same picture over and over. */
function checkVariety(types: unknown[], errors: string[]): void {
  types.forEach((type, i) => {
    if (i >= MAX_SAME_SCENE_IN_A_ROW && types.slice(i - MAX_SAME_SCENE_IN_A_ROW, i).every((earlier) => earlier === type)) {
      errors.push(`beat ${i + 1}: scene type "${String(type)}" is used on three beats in a row; change it`);
    }
  });
  if (types.length >= BEATS_NEEDING_VARIETY && new Set(types).size < MIN_SCENE_TYPES) {
    errors.push(`use at least ${MIN_SCENE_TYPES} different scene types across the video`);
  }
}

interface Found {
  errors: string[];
  /** Ids of elements that cues, links and the camera may point at. */
  ids: string[];
  refs: { path: string; target: string; list: string }[];
}

function checkFields(value: unknown, fields: Record<string, Field>, path: string, found: Found): void {
  if (!isObject(value)) {
    found.errors.push(`${path} must be an object`);
    return;
  }
  for (const key of Object.keys(value)) {
    if (!Object.hasOwn(fields, key)) found.errors.push(`${path}: unknown field "${key}"`);
  }
  for (const [key, field] of Object.entries(fields)) {
    if (value[key] === undefined) {
      if (field.required) found.errors.push(`${path}.${key} is required`);
      continue;
    }
    checkField(value[key], field, `${path}.${key}`, found);
    if (key === 'id' && field.type === 'text' && isText(value[key])) found.ids.push(value[key]);
  }
}

function checkField(value: unknown, field: Field, path: string, found: Found): void {
  switch (field.type) {
    case 'text':
      if (!isText(value)) found.errors.push(`${path} must be non-empty text`);
      else if (value.length > field.max) found.errors.push(`${path} has ${value.length} characters; the limit is ${field.max}`);
      break;
    case 'ref':
      if (!isText(value)) found.errors.push(`${path} must be an element id`);
      else found.refs.push({ path, target: value, list: field.list });
      break;
    case 'int':
      if (!Number.isInteger(value) || (value as number) < field.min || (value as number) > field.max) {
        found.errors.push(`${path} must be a whole number from ${field.min} to ${field.max}`);
      }
      break;
    case 'enum':
      if (!field.values.includes(value as string)) found.errors.push(`${path} must be one of: ${field.values.join(', ')}`);
      break;
    case 'object':
      checkFields(value, field.fields, path, found);
      break;
    case 'list':
      if (!Array.isArray(value) || value.length < field.min || value.length > field.max) {
        found.errors.push(`${path} must be a list of ${field.min} to ${field.max} items`);
      }
      if (Array.isArray(value)) value.forEach((item, i) => checkField(item, field.item, `${path}[${i}]`, found));
      break;
  }
}

/** A repeated link, or one back to its own node, draws labels on top of each other. */
function checkLinks(links: unknown, where: string, errors: string[]): void {
  const seen = new Set<string>();
  (Array.isArray(links) ? links : []).forEach((link, i) => {
    if (!isObject(link) || !isText(link.from) || !isText(link.to)) return;
    if (link.from === link.to) errors.push(`${where}: links[${i}] joins "${link.from}" to itself`);
    const pair = JSON.stringify([link.from, link.to]);
    if (seen.has(pair)) errors.push(`${where}: links[${i}] repeats the link from "${link.from}" to "${link.to}"`);
    seen.add(pair);
  });
}

function oneOf(value: unknown, allowed: string[], what: string, where: string, errors: string[]): void {
  if (typeof value !== 'string' || !allowed.includes(value)) {
    errors.push(`${where}: unknown ${what} "${String(value)}"; use one of: ${allowed.join(', ')}`);
  }
}

function checkCharacters(characters: unknown[], catalogue: Catalogue, kinds: Map<string, string>, where: string, found: Found): void {
  if (characters.length > catalogue.maxCharacters) found.errors.push(`${where}: at most ${catalogue.maxCharacters} characters`);
  const positions = new Set<unknown>();
  for (const character of characters) {
    if (!isObject(character) || !isText(character.id) || !ID_PATTERN.test(character.id)) {
      found.errors.push(`${where}: every character needs an id using a-z, 0-9 and -`);
      continue;
    }
    oneOf(character.kind, Object.keys(catalogue.characterKinds), 'character kind', where, found.errors);
    oneOf(character.action, catalogue.actions, 'action', where, found.errors);
    oneOf(character.position, catalogue.positions, 'position', where, found.errors);
    if (positions.has(character.position)) found.errors.push(`${where}: two characters are in the same position`);
    positions.add(character.position);
    const earlier = kinds.get(character.id);
    if (earlier && earlier !== character.kind) found.errors.push(`${where}: character "${character.id}" changes kind from ${earlier}`);
    kinds.set(character.id, String(character.kind));
    found.ids.push(character.id);
  }
}

export function validateStoryboard(value: unknown, beats: NarratedBeat[], config: VideoConfig): Validation<Storyboard> {
  if (!isObject(value) || !Array.isArray(value.beats)) return { errors: ['The storyboard must be an object with a "beats" list'] };
  const { catalogue, camera } = config;
  const items: unknown[] = value.beats;
  const actualIds = items.map((b) => (isObject(b) ? b.beatId : undefined));
  const expectedIds = beats.map((b) => b.id);
  const errors: string[] = [];
  if (JSON.stringify(actualIds) !== JSON.stringify(expectedIds)) {
    errors.push(`beatId values must be exactly, in order: ${expectedIds.join(', ')}`);
  }

  const kinds = new Map<string, string>();
  let previousMove: unknown;
  const result: StoryboardBeat[] = [];

  items.forEach((beat, index) => {
    const where = `beat ${index + 1}`;
    if (!isObject(beat)) {
      errors.push(`${where} must be an object`);
      return;
    }
    const found: Found = { errors, ids: [], refs: [] };
    const characters = beat.characters ?? [];
    const cues = beat.cues ?? [];
    if (!Array.isArray(characters) || !Array.isArray(cues)) {
      errors.push(`${where}: characters and cues must be lists`);
      return;
    }

    const scene = isObject(beat.scene) ? beat.scene : {};
    const type = String(scene.type);
    const sceneType = Object.hasOwn(catalogue.sceneTypes, type) ? catalogue.sceneTypes[type] : undefined;
    if (!sceneType) oneOf(scene.type, Object.keys(catalogue.sceneTypes), 'scene type', where, errors);
    else {
      checkFields(scene.content, sceneType.fields, `${where} content`, found);
      const minimum = sceneType.minCharacters ?? 0;
      if (characters.length < minimum) errors.push(`${where}: ${type} needs at least ${minimum} character`);
    }
    checkCharacters(characters, catalogue, kinds, where, found);

    const targets = new Set<string>();
    for (const id of found.ids) {
      if (targets.has(id)) errors.push(`${where}: duplicate element id "${id}"`);
      targets.add(id);
    }
    const checkTarget = (target: unknown, what: string) => {
      if (typeof target !== 'string' || !targets.has(target)) errors.push(`${where}: ${what} "${String(target)}" names no element in this beat`);
    };
    for (const ref of found.refs) {
      const content = isObject(scene.content) ? scene.content : {};
      const list = Array.isArray(content[ref.list]) ? (content[ref.list] as unknown[]) : [];
      if (!list.some((item) => isObject(item) && item.id === ref.target)) {
        errors.push(`${ref.path} "${ref.target}" names no item in ${ref.list}`);
      }
    }
    if (type === 'flow-diagram' && isObject(scene.content)) checkLinks(scene.content.links, where, errors);

    if (cues.length > catalogue.maxCues) errors.push(`${where}: at most ${catalogue.maxCues} cues`);
    for (const cue of cues as unknown[]) {
      if (!isObject(cue)) {
        errors.push(`${where}: every cue must be an object`);
        continue;
      }
      if (typeof cue.at !== 'number' || cue.at < 0 || cue.at > 1) errors.push(`${where}: cue at must be a number from 0 to 1`);
      checkTarget(cue.target, 'cue target');
      oneOf(cue.effect, catalogue.effects, 'effect', where, errors);
      if (cue.sound !== undefined) oneOf(cue.sound, catalogue.sounds, 'sound', where, errors);
    }

    oneOf(beat.transition, catalogue.transitions, 'transition', where, errors);

    const shot = isObject(beat.camera) ? beat.camera : undefined;
    if (!shot) errors.push(`${where}: camera must be an object`);
    else {
      const name = String(shot.move);
      const move = Object.hasOwn(camera.moves, name) ? camera.moves[name] : undefined;
      if (!move) oneOf(shot.move, Object.keys(camera.moves), 'camera move', where, errors);
      else {
        const role = beats[index]?.role;
        if (role && !camera.roleMoves[role]?.includes(name)) {
          errors.push(`${where}: camera move "${name}" is not allowed for role "${role}"; use one of: ${camera.roleMoves[role]?.join(', ')}`);
        }
        if (!move.static && name === previousMove) errors.push(`${where}: camera move "${name}" is used on consecutive beats`);
        if (move.usesTarget && shot.target === undefined) errors.push(`${where}: camera move "${name}" needs a target`);
      }
      if (shot.target !== undefined) checkTarget(shot.target, 'camera target');
      previousMove = shot.move;
    }

    result.push({ ...(beat as unknown as StoryboardBeat), characters: characters as StoryboardBeat['characters'], cues: cues as StoryboardBeat['cues'] });
  });

  checkVariety(items.map((b) => (isObject(b) && isObject(b.scene) ? b.scene.type : undefined)), errors);

  return errors.length ? { errors } : { value: { beats: result }, errors };
}

export function generateStoryboard(chat: ChatFn, beats: NarratedBeat[], config: VideoConfig): Promise<Storyboard> {
  const skill = findSkillByRole('video-storyboard');
  const summary = beats.map(({ id, role, narration, visualIntent, audioMs }) => ({ id, role, narration, visualIntent, audioMs }));
  return generateValidated({
    step: 'storyboard',
    chat,
    system: renderTemplate(skill.instructions, {
      CATALOGUE: JSON.stringify(config.catalogue, null, 2),
      CAMERA_RULES: JSON.stringify(config.camera, null, 2),
    }),
    user: `Storyboard these narrated beats:\n\n${JSON.stringify(summary, null, 2)}`,
    validate: (value) => validateStoryboard(value, beats, config),
  });
}
