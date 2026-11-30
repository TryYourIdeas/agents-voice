import type { Style } from '../../types.ts';
import { characterScene } from './character-scene.ts';
import { chatWindow } from './chat-window.ts';
import { comparison } from './comparison.ts';
import { documentPipeline } from './document-pipeline.ts';
import { neuralNetwork } from './neural-network.ts';
import { shieldAttack } from './shield-attack.ts';
import { flowDiagram } from './flow-diagram.ts';
import { titleCard } from './title-card.ts';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SceneContext {
  /** Draw here, in stage coordinates. */
  layer: SVGGElement;
  /** The part of the stage left free by characters and captions. */
  area: Rect;
  /** 1/1080 of the frame's shorter side. */
  unit: number;
  style: Style;
  /** Horizontal position of the first character, if there is one. */
  speakerX?: number;
}

export interface Target {
  /** A group with no transform of its own; cues animate it. */
  element: SVGElement;
  /** Its centre, in stage coordinates. */
  x: number;
  y: number;
}

export interface FrameState {
  /** 0 to 1 through the beat. */
  progress: number;
  localMs: number;
  /** 0 while an element waits for its "appear" cue, 1 once shown. */
  shown(id: string): number;
  /** True when an "appear" cue decides when this element shows, instead of the scene. */
  cued(id: string): boolean;
}

export interface SceneView {
  targets: Map<string, Target>;
  update(frame: FrameState): void;
}

export type SceneDrawing = (ctx: SceneContext, content: Record<string, unknown>) => SceneView;

export const SCENES: Record<string, SceneDrawing> = {
  'title-card': titleCard,
  'flow-diagram': flowDiagram,
  'character-scene': characterScene,
  'chat-window': chatWindow,
  'neural-network': neuralNetwork,
  'shield-attack': shieldAttack,
  'document-pipeline': documentPipeline,
  comparison,
};
