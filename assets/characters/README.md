# Characters

The recurring cast of the animations, as reusable SVG code with their descriptions.

![Every character in every action](preview.png)

| Kind (id in code) | Name | File |
|---|---|---|
| `person` | You (the person) | [`person.ts`](person.ts) |
| `attacker` | Attacker | [`attacker.ts`](attacker.ts) |
| `ai` | Robot agent | [`robot.ts`](robot.ts) |

## Descriptions
[`characters.json`](characters.json) is the single source: each character's role, appearance, personality, colours, when to use it, and what each action looks like. The `summary` and `useWhen` texts are given to the `video-storyboard` skill, so editing them changes how the model casts the characters. Use the other fields to keep a character consistent anywhere else, such as in illustrations or prompts.

## Actions
`idle`, `talk`, `point`, `think`, `react`. Gestures point toward the middle of the scene, so `position` (`left`, `center`, `right`) decides which way they face.

## Reusing the code
The folder imports nothing outside itself, so you can copy it into another project. The drawing code is browser TypeScript that creates SVG elements.

```ts
import { DEFAULT_THEME, characterCss, drawCharacter } from './index.ts';

// Once per page: the looping motion (breathing, blinking, talking, the jump, glowing lights).
document.head.appendChild(document.createElement('style')).textContent = characterCss(DEFAULT_THEME);

// A character is 200 wide and about 400 tall, with its feet at (0, 0). Place and scale the group around it.
const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
group.setAttribute('transform', 'translate(300 700) scale(1.2)');
svg.appendChild(group);
drawCharacter(group, { id: 'bot', kind: 'ai', action: 'talk', position: 'left' }, DEFAULT_THEME);
```

Motion is CSS animation. For frame-exact video, pause each of `document.getAnimations()` and set its `currentTime`, as `video-engine/stage/main.ts` does.

Pass your own object in place of `DEFAULT_THEME` to recolour or retime. The video engine passes `config/video/style.json`; a test keeps its defaults equal to `DEFAULT_THEME`. Hair, face and the robot's metal colours are fixed in the character files.

[`render-preview.ts`](render-preview.ts) is a complete working example, and regenerates `preview.png`: `node assets/characters/render-preview.ts` (needs Playwright).

## Adding a character
1. Add `<name>.ts` exporting a `CharacterDesign` (see `shared.ts`). Draw the head around y = -312 and the shoulders near y = -226, so the shared arms and legs fit.
2. Register it in `index.ts`.
3. Describe it in `characters.json`.
4. Run `npm test`, which fails if the code and descriptions do not match, then regenerate the preview.
