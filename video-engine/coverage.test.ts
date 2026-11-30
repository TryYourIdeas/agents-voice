import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadVideoConfig } from './config.ts';
import { SFX } from './sound.ts';
import { STAGE_EFFECTS, STAGE_TRANSITIONS } from './stage/main.ts';
import { SCENES } from './stage/scenes/index.ts';
import { CHARACTER_ACTIONS, CHARACTER_KINDS } from '../assets/characters/index.ts';
import { ICON_NAMES } from './stage/icons.ts';
import type { Field } from './types.ts';

const { catalogue, style } = loadVideoConfig();
const sorted = (list: string[]) => [...list].sort();

describe('the catalogue matches the drawings', () => {
  it('characters and actions', () => {
    expect(sorted(CHARACTER_KINDS)).toEqual(sorted(Object.keys(catalogue.characterKinds)));
    expect(sorted(CHARACTER_ACTIONS)).toEqual(sorted(catalogue.actions));
  });

  it('pictures, and every field that chooses one', () => {
    expect(sorted(ICON_NAMES)).toEqual(sorted(catalogue.icons));
    const choices: Extract<Field, { type: 'enum' }>[] = [];
    const walk = (fields: Record<string, Field>) => {
      for (const [name, field] of Object.entries(fields)) {
        if (/icon$/i.test(name)) choices.push(field as Extract<Field, { type: 'enum' }>);
        if (field.type === 'object') walk(field.fields);
        if (field.type === 'list' && field.item.type === 'object') walk(field.item.fields);
      }
    };
    for (const scene of Object.values(catalogue.sceneTypes)) walk(scene.fields);
    expect(choices.length).toBeGreaterThanOrEqual(7);
    for (const choice of choices) {
      expect(choice.values).toEqual(catalogue.icons);
      expect(choice.required).toBe(true);
    }
  });

  it('scenes, transitions, effects and sounds', () => {
    expect(sorted(Object.keys(SCENES))).toEqual(sorted(Object.keys(catalogue.sceneTypes)));
    expect(sorted(STAGE_TRANSITIONS)).toEqual(sorted(catalogue.transitions));
    expect(sorted(STAGE_EFFECTS)).toEqual(sorted(catalogue.effects));
    expect(sorted(Object.keys(SFX))).toEqual(sorted(catalogue.sounds));
  });
});

describe('telling the actors apart', () => {
  it('has its own figure for an attacker and a picture for a safeguard', () => {
    expect(catalogue.icons).toEqual(expect.arrayContaining(['person', 'robot', 'attacker', 'shield']));
    expect(CHARACTER_KINDS).toContain('attacker');
  });
});

describe('style.json', () => {
  const sources = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'assets' || entry.name === 'fixtures' ? [] : sources(file);
    return file.endsWith('.ts') && !file.endsWith('.test.ts') && entry.name !== 'types.ts' ? [fs.readFileSync(file, 'utf8')] : [];
  });
  const code = [...sources(import.meta.dirname), ...sources(path.join(import.meta.dirname, '..', 'assets', 'characters'))].join('\n');
  const keys = (value: object): string[] => Object.entries(value).flatMap(([key, inner]) => (typeof inner === 'object' ? [key, ...keys(inner)] : [key]));

  it.each(keys(style).filter((key) => key !== 'status'))('"%s" is used by the engine', (key) => {
    expect(code).toMatch(new RegExp(`\\b${key}\\b`));
  });
});
