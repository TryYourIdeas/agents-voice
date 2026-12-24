import { join } from 'path';
import Anthropic from '@anthropic-ai/sdk';
import { loadEnv } from './env.js';

const MAX_TOKENS = 2048;

const WEATHER_TOOL: Anthropic.Tool = {
  name: 'get_weather',
  description: 'Get the current weather for a city',
  input_schema: {
    type: 'object',
    properties: { city: { type: 'string', description: 'City name' } },
    required: ['city'],
  },
};

function textOf(message: Anthropic.Message): string {
  return message.content
    .filter((block): block is Anthropic.TextBlock => block.type === 'text')
    .map((block) => block.text)
    .join('')
    .trim();
}

function describe(message: Anthropic.Message): string {
  return `stop_reason=${message.stop_reason} content=${JSON.stringify(message.content)}`;
}

async function testMessage(client: Anthropic, model: string): Promise<string> {
  const message = await client.messages.create({
    model,
    max_tokens: MAX_TOKENS,
    messages: [{ role: 'user', content: 'Reply with the single word OK' }],
  });
  const text = textOf(message);
  if (!text) {
    throw new Error(`No text in response: ${describe(message)}`);
  }
  return `"${text}" (input ${message.usage.input_tokens}, output ${message.usage.output_tokens} tokens)`;
}

async function testStreaming(client: Anthropic, model: string): Promise<string> {
  const stream = client.messages.stream({
    model,
    max_tokens: MAX_TOKENS,
    messages: [{ role: 'user', content: 'Count from 1 to 5, separated by spaces' }],
  });
  let textEvents = 0;
  stream.on('text', () => textEvents++);
  const message = await stream.finalMessage();
  const text = textOf(message);
  if (!textEvents || !text) {
    throw new Error(`No streamed text (${textEvents} text events): ${describe(message)}`);
  }
  return `"${text}" (${textEvents} text events)`;
}

async function testToolUse(client: Anthropic, model: string): Promise<string> {
  const messages: Anthropic.MessageParam[] = [
    { role: 'user', content: 'What is the weather in Miami? Use the get_weather tool.' },
  ];
  const request = { model, max_tokens: MAX_TOKENS, tools: [WEATHER_TOOL] };

  const first = await client.messages.create({ ...request, messages });
  const toolUses = first.content.filter((block): block is Anthropic.ToolUseBlock => block.type === 'tool_use');
  if (first.stop_reason !== 'tool_use' || toolUses.length === 0) {
    throw new Error(`Model did not call the tool: ${describe(first)}`);
  }

  // Send a made-up result back to check that the second half of the round trip works.
  messages.push({ role: 'assistant', content: first.content });
  messages.push({
    role: 'user',
    content: toolUses.map((toolUse) => ({
      type: 'tool_result' as const,
      tool_use_id: toolUse.id,
      content: 'Sunny, 29 degrees Celsius',
    })),
  });

  const second = await client.messages.create({ ...request, messages });
  const text = textOf(second);
  if (!text.includes('29')) {
    throw new Error(`Final answer did not use the tool result: ${describe(second)}`);
  }
  return `called ${toolUses[0].name}(${JSON.stringify(toolUses[0].input)}), answered "${text}"`;
}

async function main() {
  const env = loadEnv(join(import.meta.dirname, '.env'));
  for (const name of ['ANTHROPIC_COMPATIBLE_BASE_URL', 'ALIBABA_API_KEY', 'ALIBABA_CHAT_MODEL']) {
    if (!env[name]) {
      throw new Error(`${name} not found in .env`);
    }
  }
  const baseURL = env.ANTHROPIC_COMPATIBLE_BASE_URL;
  const model = env.ALIBABA_CHAT_MODEL;

  // authToken: null stops the SDK from also sending an ANTHROPIC_AUTH_TOKEN from the shell to this third party.
  const client = new Anthropic({ baseURL, apiKey: env.ALIBABA_API_KEY, authToken: null });

  console.log(`Base URL: ${baseURL}\nModel:    ${model}\n`);

  const tests = [
    ['message', testMessage],
    ['streaming', testStreaming],
    ['tool use', testToolUse],
  ] as const;

  let failures = 0;
  for (const [name, test] of tests) {
    try {
      console.log(`PASS ${name}: ${await test(client, model)}`);
    } catch (err) {
      failures++;
      console.log(`FAIL ${name}: ${(err as Error).message}`);
    }
  }

  console.log(`\n${tests.length - failures}/${tests.length} tests passed`);
  process.exitCode = failures ? 1 : 0;
}

main().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
