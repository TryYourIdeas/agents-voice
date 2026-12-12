# pitch-coach agent — design

## Intent
A coaching agent, like `story-coach`, for practising pitches. The user pitches, gets a scored evaluation with
concrete fixes, then pitches again at a higher difficulty. Base material: the Asana guide "15 elevator pitch examples +
template & tips" (5-step template, 3 C's, nine styles, scenario examples, four tips, four mistakes), extended with
investor-pitch material (Kawasaki 10/20/30, Sequoia and YC outlines, Paul Graham's "How to Present to Investors").

## Scope (decided with the user)
- **General elevator pitches**: networking, job interviews ("Tell me about yourself"), sales, formal meetings,
  virtual/LinkedIn, pitching a business owner.
- **Business-idea pitches** to investors, partners, customers or a jury, including tough Q&A.
- Non-goals: reviewing slide decks/images; writing the pitch for the user; inventing facts about the user's business.

## Approaches considered
1. New named agent mirroring story-coach (agent.md + skills folder + progress file). **Chosen**: agents are
   auto-discovered from `whatsap/agents/`, so no code change; same proven persona and continuation pattern.
2. Extend story-coach with a pitch mode: rejected, it mixes two rubrics and a shared progress file.
3. A skill only on the default agent: rejected, no practice loop or progress memory.

## Design
- `whatsap/agents/pitch-coach/agent.md`: practice loop, 10-dimension rubric (hook, clarity, problem, solution, value
  proposition, audience fit, credibility, CTA/ask, conciseness, delivery), feedback format with a mandatory named
  technique + quoted example, five difficulty levels (30 s pitch → memorable → tailored → business-idea → Q&A under
  pressure), progress file `pitch-coach-progress.md` and the continuation rule.
- Seven skills under `agents/pitch-coach/skills/`: pitch-structure-templates, pitch-styles-and-hooks,
  value-proposition-and-differentiation, audience-tailoring-and-call-to-action, delivery-and-common-mistakes,
  investor-pitch-essentials, investor-qa-and-objections.
- Spoken-time estimate (130–150 wpm) so time limits are checked.
- Reach it with `@ai @agent pitch-coach …`; schedulable like story-coach.

## Testing
`whatsap/agents/pitch-coach.test.ts`: agent discovered, header covers both families, allowed-skills equals the shipped
skills, each SKILL.md exists with matching name, progress file and no-invention rule present.
