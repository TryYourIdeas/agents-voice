import fs from 'node:fs';
import path from 'node:path';
import type { Catalogue, VideoConfig } from './types.ts';

const CONFIG_DIR = path.join(import.meta.dirname, '..', 'config', 'video');
const CHARACTERS_FILE = path.join(import.meta.dirname, '..', 'assets', 'characters', 'characters.json');

/** What the storyboard skill is told about each character comes from the character assets. */
function characterKinds(): Record<string, string> {
  const { characters } = JSON.parse(fs.readFileSync(CHARACTERS_FILE, 'utf8')) as {
    characters: Record<string, { summary: string; useWhen: string }>;
  };
  return Object.fromEntries(Object.entries(characters).map(([kind, c]) => [kind, `${c.summary} ${c.useWhen}`]));
}

function readJson<T>(name: string): T {
  return JSON.parse(fs.readFileSync(path.join(CONFIG_DIR, name), 'utf8')) as T;
}

export function loadVideoConfig(): VideoConfig {
  return {
    narrative: readJson('narrative.json'),
    camera: readJson('camera.json'),
    catalogue: { ...readJson<Catalogue>('catalogue.json'), characterKinds: characterKinds() },
    style: readJson('style.json'),
    brand: readJson('brand.json'),
  };
}
