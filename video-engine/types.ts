import type { CharacterSpec } from '../assets/characters/index.ts';

export interface ScriptBeat {
  id: string;
  role: string;
  narration: string;
  visualIntent: string;
}

export interface VideoScript {
  title: string;
  beats: ScriptBeat[];
}

export interface NarratedBeat extends ScriptBeat {
  audioFile: string;
  audioMs: number;
}

export interface NarrativeRules {
  status: string;
  roles: { id: string; description: string; maxRepeat: number }[];
  totalWords: { min: number; max: number };
  maxBeatWords: number;
}

export type EasingName = 'linear' | 'inOutCubic' | 'outCubic' | 'outBack';

export interface CameraMove {
  scaleFrom: number;
  scaleTo: number;
  /** Horizontal travel when there is no target: -1 is the left limit of the free space, 1 the right. */
  xFrom: number;
  xTo: number;
  easing: EasingName;
  /** The move needs a target element. Other moves may still name one. */
  usesTarget: boolean;
  static: boolean;
}

export interface CameraConfig {
  status: string;
  moves: Record<string, CameraMove>;
  roleMoves: Record<string, string[]>;
}

export type Field =
  | { type: 'text'; max: number; required?: boolean }
  /** The id of an item in the named list of the scene's content. */
  | { type: 'ref'; list: string; required?: boolean }
  | { type: 'int'; min: number; max: number; required?: boolean }
  | { type: 'enum'; values: string[]; required?: boolean }
  | { type: 'object'; fields: Record<string, Field>; required?: boolean }
  | { type: 'list'; min: number; max: number; item: Field; required?: boolean };

export interface Catalogue {
  sceneTypes: Record<string, { description: string; fields: Record<string, Field>; minCharacters?: number }>;
  /** The pictures a scene may use for a part of a workflow. */
  icons: string[];
  characterKinds: Record<string, string>;
  actions: string[];
  positions: string[];
  transitions: string[];
  effects: string[];
  sounds: string[];
  maxCharacters: number;
  maxCues: number;
}

export interface Cue {
  /** Fraction of the beat, 0 to 1. */
  at: number;
  target: string;
  effect: string;
  sound?: string;
}

export type { CharacterSpec };

export interface StoryboardBeat {
  beatId: string;
  scene: { type: string; content: Record<string, unknown> };
  characters: CharacterSpec[];
  camera: { move: string; target?: string };
  transition: string;
  cues: Cue[];
}

export interface Storyboard {
  beats: StoryboardBeat[];
}

export interface Style {
  status: string;
  leadInMs: number;
  tailMs: number;
  transitionMs: number;
  captionMaxChars: number;
  fontFamily: string;
  /** Sizes in units of 1/1080 of the frame's shorter side. */
  fontSizes: { title: number; heading: number; label: number; body: number; caption: number };
  strokeWidth: number;
  cornerRadius: number;
  palette: Record<
    'background' | 'backgroundAccent' | 'surface' | 'ink' | 'textOnDark' | 'muted' | 'accent' | 'good' | 'bad' | 'ai' | 'skin' | 'person' | 'outline',
    string
  >;
  motion: { appearMs: number; pulseMs: number; flowMs: number; bobMs: number; blinkMs: number };
}

export interface Brand {
  name: string;
  /** Fraction of the height, at the top, kept for the logo and name. */
  barHeight: number;
  /** Height of the logo at the end, as a fraction of the frame height. */
  outroLogoHeight: number;
  outro: {
    /** What the closing caption shows. */
    caption: string;
    /** What the voice is asked to say, written so that the name is pronounced. */
    spoken: string;
    /** How long the logo takes to reach the centre. */
    moveMs: number;
    /** Pause on the finished logo. */
    holdMs: number;
  };
}

/** The recorded closing line, and how long the ending takes. */
export interface SignOff {
  audioFile: string;
  audioMs: number;
  caption: string;
  moveMs: number;
  holdMs: number;
}

/** The ending: the logo moves to the centre while the closing line is spoken. */
export interface Outro {
  startMs: number;
  durationMs: number;
  voiceStartMs: number;
  audioMs: number;
  audioFile: string;
  caption: string;
  moveMs: number;
}

export interface TimedBeat {
  storyboard: StoryboardBeat;
  narration: string;
  startMs: number;
  durationMs: number;
  voiceStartMs: number;
  audioMs: number;
}

export interface Timeline {
  width: number;
  height: number;
  fps: number;
  totalMs: number;
  frameCount: number;
  beats: TimedBeat[];
  outro?: Outro;
}

export interface VideoConfig {
  narrative: NarrativeRules;
  camera: CameraConfig;
  catalogue: Catalogue;
  style: Style;
  brand: Brand;
}

export type ChatFn = (system: string, user: string) => Promise<string>;

export interface Validation<T> {
  value?: T;
  errors: string[];
}
