// The writing model (OpenAI-compatible chat completions), with an optional fetch_url tool loop.
import { chatDispatcher } from '../http.js';
import { fetchUrl, MAX_FETCH_CHARS } from './fetch-url.ts';

export type Chat = (system: string, user: string) => Promise<string>;
export interface ChatOptions {
  tools?: boolean;
  maxIterations?: number;
  fetchImpl?: typeof fetch;
  retryDelayMs?: number;
}

const REQUEST_ATTEMPTS = 3;

const FETCH_URL_TOOL = {
  type: 'function',
  function: {
    name: 'fetch_url',
    description:
      'Fetch the contents of a URL over HTTP(S) and return it as plain text (HTML is stripped of tags). ' +
      `Content longer than ${MAX_FETCH_CHARS} characters is truncated (see the "truncated" field). ` +
      'This is expected for long pages: work with the text you get back rather than searching for mirrors, ' +
      'proxies, or alternate sources to retrieve the rest.',
    parameters: {
      type: 'object',
      properties: { url: { type: 'string', description: 'The fully-qualified URL to fetch, e.g. https://example.com' } },
      required: ['url'],
    },
  },
};

const FINAL_ROUND =
  'You have used all available tool calls. Do not request any more tools. Write the complete response now using ' +
  'only the information already gathered.';

async function runTool(name: string, argsJson: string): Promise<string> {
  try {
    if (name !== 'fetch_url') throw new Error(`Unknown tool: ${name}`);
    return JSON.stringify(await fetchUrl(JSON.parse(argsJson || '{}').url));
  } catch (err) {
    console.log(`  [tool loop] ${name} failed: ${(err as Error).message}`);
    return JSON.stringify({ error: (err as Error).message });
  }
}

export function createChat(env: Record<string, string>, opts: ChatOptions = {}): Chat {
  const required = (name: string): string => {
    if (!env[name]) throw new Error(`${name} not found in .env`);
    return env[name];
  };
  const apiKey = required('ALIBABA_API_KEY');
  const url = required('ALIBABA_COMPATIBLE_BASE_URL') + required('ALIBABA_CHAT_COMPLETIONS_PATH');
  const model = required('ALIBABA_CHAT_MODEL');
  const { tools = false, maxIterations = 5, fetchImpl = fetch, retryDelayMs = 2000 } = opts;

  // Retries only network failures (fetch throws); an HTTP error response is returned to the caller.
  async function post(body: object): Promise<any> {
    let response: Response;
    for (let attempt = 1; ; attempt++) {
      try {
        response = await fetchImpl(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
          body: JSON.stringify(body),
          dispatcher: chatDispatcher,
        } as RequestInit);
        break;
      } catch (err) {
        const { message, cause } = err as Error & { cause?: { code?: string; message?: string } };
        const reason = cause ? ` (${cause.code || cause.message})` : '';
        if (attempt >= REQUEST_ATTEMPTS) throw new Error(`${message}${reason} after ${attempt} attempts`);
        console.log(`  [chat] network error${reason}, retrying (attempt ${attempt}/${REQUEST_ATTEMPTS})`);
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs * attempt));
      }
    }
    if (!response.ok) throw new Error(`Chat request failed (${response.status}): ${await response.text()}`);
    const result = await response.json();
    const message = result.choices?.[0]?.message;
    if (!message) throw new Error(`Unexpected response: ${JSON.stringify(result)}`);
    return message;
  }

  return async (system, user) => {
    const messages: unknown[] = [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ];
    const rounds = tools ? maxIterations : 0;
    // The last round is tool-free: once the research budget is spent, the model must answer, not fail the run.
    for (let round = 0; round <= rounds; round++) {
      const final = round === rounds;
      if (tools && final) messages.push({ role: 'user', content: FINAL_ROUND });
      else if (tools) console.log(`  [tool loop] iteration ${round + 1}/${maxIterations}`);

      const message = await post({ model, messages, tools: final ? undefined : [FETCH_URL_TOOL] });
      if (!message.tool_calls?.length) {
        if (!message.content) throw new Error('Unexpected response: empty answer');
        return message.content;
      }
      if (final) throw new Error('Model requested tools after the final round');

      messages.push(message);
      for (const call of message.tool_calls) {
        console.log(`  [tool loop] model called ${call.function.name}(${call.function.arguments})`);
        messages.push({ role: 'tool', tool_call_id: call.id, content: await runTool(call.function.name, call.function.arguments) });
      }
    }
    throw new Error('Tool loop ended without a final answer');
  };
}

/** The two ways the writing steps call the model: without tools, and with fetch_url. */
export function createChats(env: Record<string, string>, maxIterations = 5) {
  return { plain: createChat(env), tools: createChat(env, { tools: true, maxIterations }) };
}
