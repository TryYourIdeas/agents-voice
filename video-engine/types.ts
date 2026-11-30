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

export interface VideoConfig {
  narrative: NarrativeRules;
}

export type ChatFn = (system: string, user: string) => Promise<string>;

export interface Validation<T> {
  value?: T;
  errors: string[];
}
