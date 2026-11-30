import { describe, expect, it } from 'vitest';
import { generateValidated, parseJsonReply, renderTemplate } from './llm.ts';

describe('parseJsonReply', () => {
  it('accepts bare and fenced JSON', () => {
    expect(parseJsonReply(' {"a":1}\n')).toEqual({ a: 1 });
    expect(parseJsonReply('Here:\n```json\n{"a":1}\n```\n')).toEqual({ a: 1 });
  });
  it.each(['Sure! The script is ready.', '{"a": 1', '```json\n{"a":\n```'])('rejects %j', (reply) => {
    expect(() => parseJsonReply(reply)).toThrow(/not valid JSON/);
  });
});

describe('generateValidated', () => {
  const validate = (value: unknown) =>
    (value as { ok?: boolean }).ok ? { value: value as { ok: boolean }, errors: [] } : { errors: ['ok must be true'] };

  function scripted(replies: string[]) {
    const users: string[] = [];
    const chat = async (_system: string, user: string) => { users.push(user); return replies[users.length - 1]; };
    return { users, chat };
  }

  it('sends the errors back and returns the corrected value', async () => {
    const { users, chat } = scripted(['{"ok":false}', '{"ok":true}']);
    await expect(generateValidated({ step: 'script', chat, system: 's', user: 'the post', validate })).resolves.toEqual({ ok: true });
    expect(users[1]).toContain('the post');
    expect(users[1]).toContain('ok must be true');
    expect(users[1]).toContain('{"ok":false}');
  });

  it('fails after three attempts, naming the step', async () => {
    const { users, chat } = scripted(['prose', '{"ok":false}', '{"ok":false}', '{"ok":true}']);
    await expect(generateValidated({ step: 'storyboard', chat, system: 's', user: 'u', validate }))
      .rejects.toThrow(/storyboard.*3 attempts.*ok must be true/s);
    expect(users).toHaveLength(3);
    expect(users[1]).toMatch(/not valid JSON/);
  });
});

describe('renderTemplate', () => {
  it('fills placeholders', () => {
    expect(renderTemplate('a {{X}} b {{X}}', { X: '$&1' })).toBe('a $&1 b $&1');
  });
  it('rejects unresolved placeholders and unused variables', () => {
    expect(() => renderTemplate('{{X}} {{Y}}', { X: '1' })).toThrow(/Y/);
    expect(() => renderTemplate('{{X}}', { X: '1', Z: '2' })).toThrow(/Z/);
  });
});
