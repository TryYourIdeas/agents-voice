# Backlog

## Breeze TTS 2 and Step-Audio-EditX compose variants
- **Description:** two more variants of `whatsap-lfm3-stt-tts-vision-docker-compose.yml`, each with its own `/tts`-contract service, like `kokoro-tts`. Breeze TTS 2 is `BreezeBlue/Breeze-TTS-2` (weights non-commercial; confirm that is the intended model, not MediaTek's Breeze2-VITS/BreezyVoice). Step-Audio-EditX (3B) needs ~12 GB VRAM.
- **Value:** compare TTS quality/latency across models on the same bot.
- **If not done:** only LFM3-Audio and Kokoro are available for spoken replies.
- **Open decision:** how EditX shares a 12 GB GPU with the two llama-servers and lfm3-audio (drop the vision server, use the Int4 checkpoint, or run on CPU).

## Pass the reply language to TTS
- **Description:** whatsap's `lib/voice-reply.ts` sends only `text` and `voice`, so Kokoro (and lfm3-audio) read everything with the English voice.
- **Value:** correct pronunciation for Portuguese/Spanish/etc. replies (Kokoro already supports `language`).
- **If not done:** non-English voice notes are mispronounced.


## Replay: images and audio

- **Description:** logs keep `[image …]` placeholders, never the media, so a replay of a turn that carried an image or a voice note only sees text.
- **Value:** faithful replays of vision/voice turns.
- **If not done:** such replays answer a different (text-only) question; compare them with care.

## Conversation compaction follow-ups (2026-12-14)

| Task | Value | Consequence of not doing it |
| --- | --- | --- |
| Shorten the 10-minute extraction timeout and back off after repeated failures | Chats are not held up by a failing model | A hung or unreadable model call delays that chat's next message, again after every reply |
| Cap or tidy `user-facts.md` | Keeps the prompt small and free of contradictions | The file is added to every direct-chat prompt and only grows |
| Check `CONVERSATION_COMPACTION_STRATEGY` at startup | A typo is seen at once | It only shows as an error in the log after each reply, and nothing is compacted |
| Put a temporary folder behind the compaction tests that write to `whatsap/devices/compaction-it` | Tests never touch the private data folder | A killed test run leaves a test device folder behind |
| Note in `docs/agent-logs.md` that turn durations include waiting for compaction | Log analysis is not misread | Slow turns look like slow models |

## ai-extension: form filling in iframes and custom drop-downs

- **What:** scan forms inside iframes; fill ARIA combobox/listbox widgets (e.g. Google Forms drop-downs).
- **Value:** works on embedded application forms and widget libraries.
- **Without it:** those fields are not offered and must be filled by hand.

## ai-extension: manage the text database from the panel

- **What:** list, edit and delete notes; replace an old answer instead of adding a newer file.
- **Value:** the database stays small and free of outdated facts.
- **Without it:** every typed answer adds a file; cleanup is manual in `ai-extension/server/knowledge/`.

## Side panel: web searches can carry data out

- **What:** ask before a web search or fetch made after private memory or files were read in the browser channel.
- **Value:** closes the remaining way a hostile page could move something private outside.
- **Without it:** a page could steer the agent into putting remembered facts in a search query.

## Side panel: act from the browser with confirmation

- **What:** let the panel schedule, send or draft mail, each confirmed in the panel.
- **Value:** follow up on a page without switching to WhatsApp.
- **Without it:** those are only available on WhatsApp.

## Side panel: log model calls of the form steps

- **What:** send the model calls of Fill form and Add to database to the bot with the log entry.
- **Value:** wrong form answers can be analysed.
- **Without it:** the log shows only the request and the result.
