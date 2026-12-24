import type { Storyboard, VideoScript } from '../types.ts';

const ROLES = ['hook', 'setup', 'question', 'explanation', 'turn', 'reveal', 'payoff'];
const MOVES = ['push-in', 'hold', 'push-in', 'hold', 'pull-out', 'reveal', 'hold'];

/** A script and a storyboard that pass validation, as a stand-in for the chat model. */
export const SCRIPT: VideoScript = {
  title: 'Hidden orders',
  beats: ROLES.map((role) => ({ id: role, role, narration: `This is the ${role} line and it has exactly twelve words in it.`, visualIntent: 'a title' })),
};

const sceneFor = (i: number, role: string) => [
  { type: 'title-card', content: { title: role } },
  { type: 'chat-window', content: { messages: [{ id: 'm1', from: 'user', text: role }] } },
  { type: 'neural-network', content: { layers: 2, inputLabel: role, inputIcon: 'person', outputLabel: role, outputIcon: 'document' } },
][i % 3];

export const STORYBOARD: Storyboard = {
  beats: ROLES.map((role, i) => ({
    beatId: role, scene: sceneFor(i, role), characters: [], camera: { move: MOVES[i] }, transition: 'cut', cues: [],
  })),
};
