export interface VideoSettings {
  apiKey: string;
  apiBaseUrl: string;
  audioModel: string;
  audioPath: string;
  audioVoice: string;
  width: number;
  height: number;
  fps: number;
  debug: boolean;
}

export function readVideoSettings(env: Record<string, string>): VideoSettings {
  const required = (name: string): string => {
    if (!env[name]) throw new Error(`${name} not found in .env`);
    return env[name];
  };
  const integer = (name: string, isValid: (n: number) => boolean, expected: string): number => {
    const value = Number(required(name));
    if (!Number.isInteger(value) || !isValid(value)) {
      throw new Error(`${name} must be ${expected}, got "${env[name]}"`);
    }
    return value;
  };
  // H.264 with yuv420p needs even dimensions.
  const dimension = (name: string) => integer(name, (n) => n > 0 && n % 2 === 0, 'a positive even integer');

  return {
    apiKey: required('ALIBABA_API_KEY'),
    apiBaseUrl: required('ALIBABA_API_BASE_URL'),
    audioModel: required('ALIBABA_AUDIO_MODEL'),
    audioPath: required('ALIBABA_AUDIO_GENERATION_PATH'),
    audioVoice: required('ALIBABA_AUDIO_VOICE'),
    width: dimension('VIDEO_WIDTH'),
    height: dimension('VIDEO_HEIGHT'),
    fps: integer('VIDEO_FPS', (n) => n >= 1 && n <= 60, 'an integer from 1 to 60'),
    debug: env.NUXT_ADD_DEBUG_LOGS === 'true',
  };
}
