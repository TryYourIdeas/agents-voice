# langchain-agent-kit

Shared LangChain agent building blocks for `whatsap/` and `ai-extension/server/`:
frontmatter parsing (`parseFrontmatter`, `parseMetadataField`, `parseMetadataListField`),
the skills progressive-disclosure middleware (`createSkillMiddleware`, `loadSkills`), and
model-call logging (`createLogModelCallMiddleware`).

Consumed via a `file:` dependency while it stays workspace-local — see each consumer's own
`package.json`. No build step: like both consumers, this package runs directly via Node's
native TypeScript support.

Run this package's own tests: `pnpm test` (from this directory).

## Agent log

`agent-logs.ts` (`loggedTurn`, `logEvent`, `openLogsDb`) and `agentLogsMiddleware` write the SQLite log shown
on the web UI's `/logs` page. Both `whatsap` and `ai-extension/server` use it; schema and settings are in
`whatsap/docs/agent-logs.md`. Its tests are in `whatsap/lib/agent-logs.test.ts`.
