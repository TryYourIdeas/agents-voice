// model.ts needs a model name and a key even when no model is called.
process.env.ANTHROPIC_MODEL ||= "test-model";
process.env.ANTHROPIC_API_KEY ||= "test-key";
process.env.EXTENSION_ID ||= "test-extension-id";
process.env.JOBS_DB ||= ":memory:";
