const { Agent } = require('undici');

// Node's default fetch gives up after 5 minutes waiting for response headers (UND_ERR_HEADERS_TIMEOUT).
// Non-streaming chat completions for long posts can take longer than that.
const CHAT_TIMEOUT_MS = 15 * 60 * 1000;

const chatDispatcher = new Agent({ headersTimeout: CHAT_TIMEOUT_MS, bodyTimeout: CHAT_TIMEOUT_MS });

module.exports = { chatDispatcher };
