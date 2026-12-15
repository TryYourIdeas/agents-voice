// agent.ts throws at import time if ANTHROPIC_MODEL isn't set. Tests that
// only exercise pure logic (context.ts, frontmatter.ts) transitively import
// it through http.ts/agent.ts, so default it here — same pattern as
// whatsap/vitest.setup.ts.
process.env.ANTHROPIC_MODEL ||= "test-model";
// Tests must not write to a real agent log; chat-log.test.ts turns it on in memory.
process.env.AGENT_LOGS_ENABLED = "false";
process.env.ANTHROPIC_API_KEY ||= "test-key";
process.env.EXTENSION_ID ||= "test-extension-id";
