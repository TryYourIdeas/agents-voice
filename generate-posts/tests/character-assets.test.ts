import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CHARACTER_ACTIONS, CHARACTER_KINDS, DEFAULT_THEME } from '../assets/characters/index.ts';
import { renderPreview } from '../assets/characters/render-preview.ts';
import { loadVideoConfig } from '../video-engine/config.ts';

const DIR = path.join(import.meta.dirname, '..', 'assets', 'characters');
const read = (name: string) => fs.readFileSync(path.join(DIR, name), 'utf8');
const descriptions = JSON.parse(read('characters.json'));
const config = loadVideoConfig();

describe('assets/characters', () => {
  it('describes every character and action that the code draws, and no others', () => {
    expect(Object.keys(descriptions.characters).sort()).toEqual([...CHARACTER_KINDS].sort());
    expect(Object.keys(descriptions.actions).sort()).toEqual([...CHARACTER_ACTIONS].sort());
  });

  it.each(Object.entries<any>(descriptions.characters))('gives "%s" everything needed to reuse it', (_kind, character) => {
    for (const field of ['name', 'summary', 'role', 'appearance', 'personality', 'useWhen']) {
      expect(character[field], field).toEqual(expect.stringMatching(/\S{3}/));
    }
    expect(Object.keys(character.colors).length).toBeGreaterThanOrEqual(3);
    expect(fs.existsSync(path.join(DIR, character.file))).toBe(true);
    // Every colour listed is really used by the drawing code or its default theme.
    const code = read(character.file) + read('shared.ts');
    for (const hex of Object.values<string>(character.colors)) expect(code.toLowerCase(), hex).toContain(hex.toLowerCase());
  });

  it('gives the storyboard skill these descriptions', () => {
    for (const [kind, character] of Object.entries<any>(descriptions.characters)) {
      expect(config.catalogue.characterKinds[kind]).toBe(`${character.summary} ${character.useWhen}`);
    }
    expect(JSON.parse(fs.readFileSync(path.join(DIR, '..', '..', 'config', 'video', 'catalogue.json'), 'utf8')).characterKinds).toBeUndefined();
  });

  it('uses the same colours and timing by default as the video style', () => {
    for (const group of ['palette', 'motion'] as const) {
      for (const [key, value] of Object.entries(DEFAULT_THEME[group])) {
        expect(value, `${group}.${key}`).toBe((config.style[group] as Record<string, unknown>)[key]);
      }
    }
  });

  it('can be copied elsewhere: the character code imports nothing outside its folder', () => {
    for (const name of fs.readdirSync(DIR).filter((f) => f.endsWith('.ts') && f !== 'render-preview.ts')) {
      for (const [, from] of read(name).matchAll(/from '([^']+)'/g)) expect(from, name).toMatch(/^\.\/[\w-]+\.ts$/);
    }
  });

  it('draws every character in every action using only this folder', async () => {
    const preview = await renderPreview();
    expect(preview.drawn).toBe(CHARACTER_KINDS.length * CHARACTER_ACTIONS.length);
    expect(preview.png.subarray(1, 4).toString()).toBe('PNG');
  }, 60000);
});
