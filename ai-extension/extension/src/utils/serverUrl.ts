/** The ai-extension server. Its port comes from the repo root .env at build time. */
export const SERVER_URL = `http://localhost:${import.meta.env.AI_EXTENSION_PORT || 3200}`;
