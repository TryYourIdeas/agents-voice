import fs from 'node:fs';
import path from 'node:path';
import type { VideoConfig } from './types.ts';

const CONFIG_DIR = path.join(import.meta.dirname, '..', 'config', 'video');

function readJson<T>(name: string): T {
  return JSON.parse(fs.readFileSync(path.join(CONFIG_DIR, name), 'utf8')) as T;
}

export function loadVideoConfig(): VideoConfig {
  return {
    narrative: readJson('narrative.json'),
    camera: readJson('camera.json'),
    catalogue: readJson('catalogue.json'),
    style: readJson('style.json'),
  };
}
