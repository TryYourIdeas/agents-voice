import { describe, expect, it } from 'vitest';
import { loadVideoConfig } from './config.ts';
import { BEATS, storyboard } from './fixtures/storyboard.ts';
import { generateStoryboard, validateStoryboard } from './storyboard.ts';

const config = loadVideoConfig();
const errorsAfter = (mutate: (board: any) => void) => {
  const board = storyboard() as any;
  mutate(board);
  return validateStoryboard(board, BEATS, config).errors.join('\n');
};
const flow = (b: any) => b.beats[1];

describe('camera rules', () => {
  it('covers every narrative role and uses every move', () => {
    for (const role of config.narrative.roles) expect(config.camera.roleMoves[role.id]?.length, role.id).toBeGreaterThan(0);
    const used = new Set(Object.values(config.camera.roleMoves).flat());
    expect([...used].sort()).toEqual(Object.keys(config.camera.moves).sort());
  });
});

describe('validateStoryboard', () => {
  it('accepts a valid storyboard', () => {
    expect(errorsAfter(() => {})).toBe('');
    expect(validateStoryboard(storyboard(), BEATS, config).value).toEqual(storyboard());
  });

  it('accepts a malicious email as a picture', () => {
    expect(errorsAfter((b) => { flow(b).scene.content.nodes[0].icon = 'malicious-email'; })).toBe('');
  });

  it('defaults omitted characters and cues to empty lists', () => {
    const board = storyboard() as any;
    delete board.beats[0].characters;
    delete board.beats[0].cues;
    expect(validateStoryboard(board, BEATS, config).value?.beats[0]).toMatchObject({ characters: [], cues: [] });
  });

  const node = (i: number) => ({ id: `n${i}`, label: 'x', icon: 'robot' });
  const person = (id: string, position: string) => ({ id, kind: 'person', action: 'idle', position });

  it.each<[string, (b: any) => void, RegExp]>([
    ['a missing beat', (b) => b.beats.pop(), /beatId/],
    ['an extra beat', (b) => b.beats.push({ ...b.beats[0], beatId: 'zz' }), /beatId/],
    ['reordered beats', (b) => b.beats.reverse(), /beatId/],
    ['an unknown scene type', (b) => { b.beats[0].scene.type = 'pie'; }, /scene type "pie"/],
    ['an unknown character kind', (b) => { flow(b).characters[0].kind = 'robot'; }, /kind "robot"/],
    ['an unknown action', (b) => { flow(b).characters[0].action = 'dance'; }, /action "dance"/],
    ['an unknown position', (b) => { flow(b).characters[0].position = 'top'; }, /position "top"/],
    ['an unknown transition', (b) => { b.beats[0].transition = 'spin'; }, /transition "spin"/],
    ['an unknown effect', (b) => { flow(b).cues[0].effect = 'explode'; }, /effect "explode"/],
    ['an unknown sound', (b) => { flow(b).cues[0].sound = 'boom'; }, /sound "boom"/],
    ['an unknown move', (b) => { b.beats[0].camera.move = 'orbit'; }, /move "orbit"/],
    ['an unknown content field', (b) => { b.beats[0].scene.content.color = 'red'; }, /unknown field "color"/],
    ['a missing required field', (b) => { delete b.beats[0].scene.content.title; }, /title is required/],
    ['a node without a picture', (b) => { delete flow(b).scene.content.nodes[0].icon; }, /icon is required/],
    ['an unknown picture', (b) => { flow(b).scene.content.nodes[0].icon = 'unicorn'; }, /icon must be one of: person, attacker, robot/],
    ['text over its limit', (b) => { b.beats[0].scene.content.title = 'x'.repeat(41); }, /title.*40/],
    ['a list that is too short', (b) => { flow(b).scene.content.nodes = [node(1)]; }, /nodes.*2 to 5/],
    ['a list that is too long', (b) => { flow(b).scene.content.nodes = [1, 2, 3, 4, 5, 6].map(node); }, /nodes.*2 to 5/],
    ['a duplicate element id', (b) => { flow(b).scene.content.nodes[1].id = 'user'; }, /duplicate element id "user"/],
    ['a character reusing an element id', (b) => { flow(b).characters[0].id = 'model'; }, /duplicate element id "model"/],
    ['a link to nothing', (b) => { flow(b).scene.content.links[0].to = 'db'; }, /^beat 2 content\.links\[0\]\.to "db" names no item in nodes$/m],
    ['a link to a character', (b) => { flow(b).scene.content.links[0].to = flow(b).characters[0].id; }, /links\[0\]\.to "ana" names no item in nodes/],
    ['a link from a node to itself', (b) => { flow(b).scene.content.links[0].to = flow(b).scene.content.links[0].from; }, /links\[0\] joins "[a-z0-9-]+" to itself/],
    ['a repeated link', (b) => { const links = flow(b).scene.content.links; links.splice(1, links.length - 1, { ...links[0], label: 'again' }); }, /links\[1\] repeats the link from/],
    ['a cue on nothing', (b) => { flow(b).cues[0].target = 'db'; }, /"db" names no element/],
    ['a camera target that is nothing', (b) => { b.beats[2].camera.target = 'db'; }, /"db" names no element/],
    ['follow without a target', (b) => { delete b.beats[2].camera.target; }, /follow.*target/],
    ['a move the role does not allow', (b) => { b.beats[0].camera.move = 'pan'; }, /"pan" is not allowed for role "hook"/],
    ['a cue before the beat', (b) => { flow(b).cues[0].at = -0.1; }, /at must be/],
    ['a cue after the beat', (b) => { flow(b).cues[0].at = 1.1; }, /at must be/],
    ['three characters', (b) => { flow(b).characters = [person('a', 'left'), person('c', 'center'), person('d', 'right')]; }, /at most 2 characters/],
    ['two characters in one place', (b) => { flow(b).characters = [person('a', 'left'), person('c', 'left')]; }, /same position/],
    ['a character that changes kind', (b) => { b.beats[2].characters[0].kind = 'ai'; }, /"ana".*kind/],
    ['seven cues', (b) => { flow(b).cues = Array(7).fill(flow(b).cues[0]); }, /at most 6 cues/],
    ['a character scene without a character', (b) => { b.beats[0].scene = { type: 'character-scene', content: { bubble: 'Hm', bubbleType: 'think' } }; }, /at least 1 character/],
    ['a bad enum value', (b) => { b.beats[0].scene = { type: 'character-scene', content: { bubble: 'Hm', bubbleType: 'shout' } }; b.beats[0].characters = [person('z', 'left')]; }, /bubbleType.*say, think/],
    ['an integer out of range', (b) => { b.beats[0].scene = { type: 'neural-network', content: { layers: 5, inputLabel: 'a', outputLabel: 'b' } }; }, /layers.*2 to 4/],
    ['a null beat', (b) => { b.beats[0] = null; }, /beat 1/],
    ['a null camera', (b) => { b.beats[0].camera = null; }, /camera/],
  ])('reports %s', (_name, mutate, expected) => {
    expect(errorsAfter(mutate)).toMatch(expected);
  });

  describe('variety across the video', () => {
    const seven = ['b0', 'b1', 'b2', 'b3', 'b4', 'b5', 'b6'].map((id) => ({ ...BEATS[1], id, role: 'setup' }));
    const card = { type: 'title-card', content: { title: 'x' } };
    const chat = { type: 'chat-window', content: { messages: [{ id: 'm', from: 'user', text: 'x' }] } };
    const asking = { type: 'character-scene', content: { bubble: 'x', bubbleType: 'say' } };
    const errors = (scenes: (typeof card | typeof chat | typeof asking)[]) => validateStoryboard({
      beats: scenes.map((scene, i) => ({
        beatId: seven[i].id, scene, camera: { move: 'hold' }, transition: 'cut',
        characters: scene.type === 'character-scene' ? [{ id: 'ana', kind: 'person', action: 'idle', position: 'center' }] : [],
      })),
    }, seven.slice(0, scenes.length), config).errors.join('\n');

    it('rejects one scene type three beats running', () => {
      expect(errors([card, chat, chat, chat, asking])).toMatch(/"chat-window" is used on three beats in a row/);
    });
    it('rejects a longer video that uses only two scene types', () => {
      expect(errors([card, card, chat, chat, card, card, chat])).toMatch(/at least 3 different scene types/);
    });
    it('accepts a varied video, and does not require variety of a very short one', () => {
      expect(errors([card, card, chat, chat, asking, chat, card])).toBe('');
      expect(errors([card, card, chat])).toBe('');
    });
  });

  it('rejects the same moving camera twice in a row, but allows hold twice', () => {
    const repeated = (move: string) => errorsAfter((b) => {
      b.beats[1].camera = { move };
      b.beats[2].camera = { move, target: 'ana' };
    });
    expect(repeated('pan')).toMatch(/"pan".*consecutive/);
    expect(repeated('hold')).not.toMatch(/consecutive/);
  });
});

describe('generateStoryboard', () => {
  it('sends the catalogue, camera rules and timed beats', async () => {
    let system = '';
    let user = '';
    const result = await generateStoryboard(async (s, u) => { system = s; user = u; return JSON.stringify(storyboard()); }, BEATS, config);
    expect(result).toEqual(storyboard());
    expect(system).toContain('"flow-diagram"');
    expect(system).toContain('"roleMoves"');
    expect(system).not.toContain('{{');
    expect(user).toContain('"audioMs": 2000');
    expect(user).not.toContain('/tmp/b0.wav');
  });
});
