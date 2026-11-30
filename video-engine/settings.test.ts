import { describe, expect, it } from 'vitest';
import { readVideoSettings } from './settings.ts';

const ENV = {
  ALIBABA_API_KEY: 'k', ALIBABA_API_BASE_URL: 'https://api.test', ALIBABA_AUDIO_MODEL: 'tts',
  ALIBABA_AUDIO_GENERATION_PATH: '/speech', ALIBABA_AUDIO_VOICE: 'v',
  VIDEO_WIDTH: '1080', VIDEO_HEIGHT: '1920', VIDEO_FPS: '30',
};

describe('readVideoSettings', () => {
  it('reads every value', () => {
    expect(readVideoSettings(ENV)).toEqual({
      apiKey: 'k', apiBaseUrl: 'https://api.test', audioModel: 'tts', audioPath: '/speech',
      audioVoice: 'v', width: 1080, height: 1920, fps: 30, debug: false,
    });
    expect(readVideoSettings({ ...ENV, NUXT_ADD_DEBUG_LOGS: 'true' }).debug).toBe(true);
  });

  it.each(Object.keys(ENV))('requires %s', (name) => {
    expect(() => readVideoSettings({ ...ENV, [name]: '' })).toThrow(`${name} not found in .env`);
  });

  it.each([['VIDEO_WIDTH', 'abc'], ['VIDEO_WIDTH', '0'], ['VIDEO_WIDTH', '1081'], ['VIDEO_HEIGHT', '19.5'],
    ['VIDEO_HEIGHT', '-2'], ['VIDEO_FPS', '0'], ['VIDEO_FPS', '61']])('rejects %s=%s', (name, value) => {
    expect(() => readVideoSettings({ ...ENV, [name]: value })).toThrow(name);
  });
});
