import type { NarratedBeat, Storyboard, StoryboardBeat } from '../types.ts';

export const BEATS: NarratedBeat[] = ['hook', 'setup', 'explanation'].map((role, i) => ({
  id: `b${i}`, role, narration: `Narration ${i}`, visualIntent: 'show', audioFile: `/tmp/b${i}.wav`, audioMs: 1000 * (i + 1),
}));

export function storyboard(): Storyboard {
  const base: Omit<StoryboardBeat, 'beatId' | 'camera'> = { scene: { type: 'title-card', content: { title: 'Hi' } }, characters: [], transition: 'fade', cues: [] };
  return {
    beats: [
      { ...structuredClone(base), beatId: 'b0', camera: { move: 'push-in' } },
      {
        beatId: 'b1', camera: { move: 'hold' }, transition: 'slide',
        scene: { type: 'flow-diagram', content: { nodes: [{ id: 'user', label: 'You', icon: 'person' }, { id: 'model', label: 'AI agent', icon: 'robot' }], links: [{ from: 'user', to: 'model' }] } },
        characters: [{ id: 'ana', kind: 'person', action: 'talk', position: 'left' }],
        cues: [{ at: 0.5, target: 'model', effect: 'highlight', sound: 'alert' }],
      },
      { ...structuredClone(base), beatId: 'b2', camera: { move: 'follow', target: 'ana' }, characters: [{ id: 'ana', kind: 'person', action: 'think', position: 'center' }] },
    ],
  };
}
