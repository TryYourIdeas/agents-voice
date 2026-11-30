import { describe, expect, it } from 'vitest';
import { loadVideoConfig } from './config.ts';
import { generateScript, validateScript } from './script.ts';
import type { ScriptBeat, VideoScript } from './types.ts';

const config = loadVideoConfig();
const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ');
const ROLES = ['hook', 'setup', 'question', 'explanation', 'turn', 'reveal', 'payoff'];

function script(roles = ROLES, wordsPerBeat = 15): VideoScript {
  return { title: 'T', beats: roles.map((role, i) => ({ id: `${role}-${i}`, role, narration: words(wordsPerBeat), visualIntent: 'show it' })) };
}
const errorsFor = (value: unknown) => validateScript(value, config.narrative).errors.join('\n');
const withBeat = (patch: Partial<ScriptBeat>, index = 0) => {
  const s = script();
  s.beats[index] = { ...s.beats[index], ...patch };
  return s;
};
/** A valid-order script with an exact total word count. */
function totalling(total: number): VideoScript {
  const s = script(ROLES, 10);
  s.beats[0].narration = words(total - 60);
  return s;
}

describe('narrative rules', () => {
  it('lists the provisional roles in order', () => {
    expect(config.narrative.roles.map((r) => r.id)).toEqual(ROLES);
    expect(config.narrative.status).toBe('provisional');
  });
});

describe('validateScript', () => {
  it('accepts a valid script, with explanation repeated three times', () => {
    expect(validateScript(script(), config.narrative).value).toEqual(script());
    const repeated = script(['hook', 'setup', 'question', 'explanation', 'explanation', 'explanation', 'turn', 'reveal', 'payoff'], 12);
    expect(errorsFor(repeated)).toBe('');
  });
  it('accepts totals at the limits', () => {
    for (const total of [75, 150]) {
      const s = script(ROLES, 10);
      const extra = total - 70;
      s.beats.forEach((b, i) => { b.narration = words(10 + Math.floor(extra / 7) + (i < extra % 7 ? 1 : 0)); });
      expect(errorsFor(s)).toBe('');
    }
  });
  it.each([
    ['a missing role', script(ROLES.filter((r) => r !== 'turn')), /missing role "turn"/],
    ['wrong order', script(['setup', 'hook', 'question', 'explanation', 'turn', 'reveal', 'payoff']), /order/],
    ['four explanations', script(['hook', 'setup', 'question', 'explanation', 'explanation', 'explanation', 'explanation', 'turn', 'reveal', 'payoff'], 10), /"explanation".*at most 3/],
    ['an unknown role', withBeat({ role: 'intro' }), /unknown role "intro"/],
    ['74 words', totalling(74), /74 words/],
    ['a 41-word beat', withBeat({ narration: words(41) }), /41 words/],
    ['empty narration', withBeat({ narration: '  ' }), /narration/],
    ['empty visual intent', withBeat({ visualIntent: '' }), /visualIntent/],
    ['a duplicate id', withBeat({ id: 'setup-1' }), /duplicate id "setup-1"/],
    ['a path-like id', withBeat({ id: '../x' }), /id/],
    ['no title', { ...script(), title: '' }, /title/],
    ['no beats', { title: 'T', beats: [] }, /beats/],
    ['a non-object', null, /object/],
    ['a null beat', { title: 'T', beats: [null] }, /beat 1/],
  ])('reports %s', (_name, value, expected) => {
    expect(errorsFor(value)).toMatch(expected);
  });
  it('reports 151 words', () => {
    const s = script(ROLES, 21);
    s.beats[0].narration = words(25);
    expect(errorsFor(s)).toMatch(/151 words/);
  });
});

describe('generateScript', () => {
  it('uses the video-script skill with the rules filled in', async () => {
    let system = '';
    const result = await generateScript(async (s, user) => {
      system = s;
      expect(user).toContain('The post body');
      return JSON.stringify(script());
    }, 'The post body', config);
    expect(result).toEqual(script());
    expect(system).toContain('"maxBeatWords": 40');
    expect(system).not.toContain('{{');
  });
});
