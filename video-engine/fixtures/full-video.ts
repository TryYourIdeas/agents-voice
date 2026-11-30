import type { Storyboard, VideoScript } from '../types.ts';

const ROLES = ['hook', 'setup', 'question', 'explanation', 'turn', 'reveal', 'payoff'];
const MOVES = ['push-in', 'hold', 'push-in', 'hold', 'pull-out', 'reveal', 'hold'];

/** A script and a storyboard that pass validation, as a stand-in for the chat model. */
export const SCRIPT: VideoScript = {
  title: 'Hidden orders',
  beats: ROLES.map((role) => ({ id: role, role, narration: `This is the ${role} line and it has exactly twelve words in it.`, visualIntent: 'a title' })),
};

export const STORYBOARD: Storyboard = {
  beats: ROLES.map((role, i) => ({
    beatId: role, scene: { type: 'title-card', content: { title: role } }, characters: [], camera: { move: MOVES[i] }, transition: 'cut', cues: [],
  })),
};
