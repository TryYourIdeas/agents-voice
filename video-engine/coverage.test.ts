import { describe, expect, it } from 'vitest';
import { loadVideoConfig } from './config.ts';
import { CHARACTER_ACTIONS, CHARACTER_KINDS } from './stage/characters.ts';
import { ICON_NAMES } from './stage/icons.ts';
import type { Field } from './types.ts';

const { catalogue } = loadVideoConfig();
const sorted = (list: string[]) => [...list].sort();

describe('the catalogue matches the drawings', () => {
  it('characters and actions', () => {
    expect(sorted(CHARACTER_KINDS)).toEqual(sorted(Object.keys(catalogue.characterKinds)));
    expect(sorted(CHARACTER_ACTIONS)).toEqual(sorted(catalogue.actions));
  });

  it('pictures, including those a workflow node may choose', () => {
    expect(sorted(ICON_NAMES)).toEqual(sorted(catalogue.icons));
    const nodes = catalogue.sceneTypes['flow-diagram'].fields.nodes as Extract<Field, { type: 'list' }>;
    const icon = (nodes.item as Extract<Field, { type: 'object' }>).fields.icon as Extract<Field, { type: 'enum' }>;
    expect(icon.values).toEqual(catalogue.icons);
    expect(icon.required).toBe(true);
  });
});
