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
