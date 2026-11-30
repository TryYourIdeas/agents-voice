# Features: animated videos

`post-with-animation.js` turns a queued prompt into a post and a narrated, animated explainer about it.

- **Story structure:** hook, setup, question, up to three explanation steps, turn, reveal and payoff, checked by code. 75–150 words.
- **Voice:** generated with `ALIBABA_AUDIO_MODEL`. Each scene lasts as long as its narration.
- **Concrete pictures:** a person for "you", a hooded attacker, a robot for the AI agent, a shield for a safeguard, and web pages, documents, databases, servers, emails and tools.
- **Eight scene types:** title card, workflow diagram, chat window, neural network, shield and attacks, document pipeline, comparison, and a character with a speech or thought bubble.
- **Three characters** (person, attacker and robot) with five actions: idle, talk, point, think, react. Their code and descriptions are reusable: [`assets/characters/`](../../assets/characters/README.md).
- **Camera:** six moves, limited by the beat's role in the story. The camera never crops the drawing or hides it behind captions.
- **Variety:** at least three kinds of scene, and never the same one three beats in a row.
- **Branding on every video:** the TryYourIdeas logo and name stay in the top 5% at the left of every scene. At the end the logo moves to the centre, a third of the screen high, with the name below, while the voice says "Follow TryYourIdeas.com for more tips on AI." The code adds this, so it does not depend on the model.
- **Captions**, sound effects, background music lowered under the voice.
- **Repeatable drawing:** the same storyboard produces the same frames.
- **Re-render** a finished video from its saved files without any API calls. A video saved before the closing line was added needs one speech request, once.

The style is **provisional**. It has not been measured against any reference channel.

## Limits
- Visual variety is limited to the catalogue above.
- Cues and captions inside a scene are placed proportionally, not word by word.
- Not available in the web UI.

Open items are in [`../backlog.md`](../backlog.md).
