import { buildTimeline } from '../timeline.ts';
import type { NarratedBeat, Storyboard, StoryboardBeat, Timeline, VideoConfig } from '../types.ts';

/** Three hand-written beats that exercise the first drawings, both characters and several camera moves. */
export const SAMPLE_BEATS: { role: string; narration: string; storyboard: StoryboardBeat }[] = [
  {
    role: 'hook',
    narration: 'One hidden sentence can take over your AI agent.',
    storyboard: {
      beatId: 'hook', transition: 'cut', camera: { move: 'push-in' },
      scene: { type: 'title-card', content: { title: 'The hidden instruction', subtitle: 'How prompt injection works' } },
      characters: [{ id: 'eva', kind: 'ai', action: 'idle', position: 'center' }],
      cues: [{ at: 0.35, target: 'eva', effect: 'appear', sound: 'whoosh' }],
    },
  },
  {
    role: 'explanation',
    narration: 'You ask it to read a web page, and the page quietly gives it new orders.',
    storyboard: {
      beatId: 'flow', transition: 'slide', camera: { move: 'follow', target: 'page' },
      scene: {
        type: 'flow-diagram',
        content: {
          nodes: [{ id: 'you', label: 'You', icon: 'person' }, { id: 'model', label: 'AI agent', icon: 'robot' }, { id: 'page', label: 'Web page', icon: 'webpage' }],
          links: [{ from: 'you', to: 'model', label: 'read this' }, { from: 'model', to: 'page' }, { from: 'page', to: 'model', label: 'new orders' }],
        },
      },
      characters: [],
      cues: [{ at: 0.45, target: 'page', effect: 'appear', sound: 'appear' }, { at: 0.8, target: 'page', effect: 'highlight', sound: 'alert' }],
    },
  },
  {
    role: 'payoff',
    narration: 'So treat everything it reads as a stranger talking, never as your boss.',
    storyboard: {
      beatId: 'talk', transition: 'fade', camera: { move: 'pull-out' },
      scene: { type: 'character-scene', content: { bubble: 'Is this an order, or just text?', bubbleType: 'think' } },
      characters: [{ id: 'eva', kind: 'ai', action: 'think', position: 'left' }, { id: 'ana', kind: 'person', action: 'point', position: 'right' }],
      cues: [{ at: 0.6, target: 'ana', effect: 'pulse', sound: 'success' }],
    },
  },
];

export function sampleTimeline(
  config: VideoConfig, size: { width: number; height: number; fps: number }, beats?: NarratedBeat[],
): Timeline {
  const narrated = beats ?? SAMPLE_BEATS.map((b) => ({
    id: b.storyboard.beatId, role: b.role, narration: b.narration, visualIntent: '', audioFile: '', audioMs: 1200,
  }));
  const board: Storyboard = { beats: SAMPLE_BEATS.map((b) => structuredClone(b.storyboard)) };
  return buildTimeline(narrated, board, size, config.style);
}
