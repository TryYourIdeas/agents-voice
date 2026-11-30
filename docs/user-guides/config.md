# Configuration: animated videos

## Requirements
- Node.js 26 (runs the TypeScript in `video-engine/` directly)
- `ffmpeg` and `ffprobe` on the `PATH`
- Chromium for Playwright: `npx playwright install chromium`

## `.env`
All of these are required; the code has no defaults. The post steps also need the chat variables listed in the README.

| Variable | Example | Meaning |
|---|---|---|
| `ALIBABA_API_KEY` | | API key, shared with the other pipelines |
| `ALIBABA_API_BASE_URL` | `https://token-plan.ap-southeast-1.maas.aliyuncs.com` | Host for the speech API |
| `ALIBABA_AUDIO_MODEL` | `qwen-audio-3.0-tts-plus` | Speech model |
| `ALIBABA_AUDIO_GENERATION_PATH` | `/api/v1/services/audio/tts/SpeechSynthesizer` | Speech path |
| `ALIBABA_AUDIO_VOICE` | `longanlingxin` | Voice. It must belong to the chosen model |
| `VIDEO_WIDTH`, `VIDEO_HEIGHT` | `1080`, `1920` | Frame size, even numbers. `1920`, `1080` gives a horizontal video |
| `VIDEO_FPS` | `30` | Frames per second, 1 to 60 |
| `NUXT_ADD_DEBUG_LOGS` | `true` | Optional: trace logs (never includes the API key) |

For `qwen-audio-3.0-tts-plus`, the vendor documentation lists two system voices, `longanlingxin` (female) and `longanlufeng` (male). Both were tried successfully. Try one with:

```
node video-engine/try-voice.ts longanlufeng "A sentence to hear."
```

## Music
Put audio files in `assets/music/` (see its README). **You are responsible for their licence.** With none, the code synthesises a background track. Sound effects are always synthesised.

## Rules and style: `config/video/`
The skills, the validator and the renderer read the same files. All current values are provisional.

| File | Controls |
|---|---|
| `narrative.json` | The story beats, their order, and word limits |
| `catalogue.json` | Scene types and their content, pictures, characters, actions, transitions, effects, sounds |
| `brand.json` | The brand name, the height of the top strip, the logo's size at the end, the closing caption, the words sent to the voice, and the timing of the ending. The logo itself is in `assets/brand/` |
| `camera.json` | Camera moves, their easing, and which moves each beat may use |
| `style.json` | Colours, sizes, caption length and animation timing |

A new catalogue entry also needs its drawing in `video-engine/stage/`; `npm test` fails until both exist.
