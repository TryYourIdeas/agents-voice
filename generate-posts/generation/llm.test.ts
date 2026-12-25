import { describe, expect, it, vi } from 'vitest';
import { createChat } from './llm.ts';

const env = {
  ALIBABA_API_KEY: 'k', ALIBABA_COMPATIBLE_BASE_URL: 'http://model.test',
  ALIBABA_CHAT_COMPLETIONS_PATH: '/v1/chat', ALIBABA_CHAT_MODEL: 'm',
};
const reply = (message: unknown) => new Response(JSON.stringify({ choices: [{ message }] }));
const toolCall = {
  role: 'assistant', content: null,
  tool_calls: [{ id: '1', function: { name: 'fetch_url', arguments: '{"url":"http://127.0.0.1/"}' } }],
};
const bodies = (fetchImpl: ReturnType<typeof vi.fn>) => fetchImpl.mock.calls.map((c) => JSON.parse(c[1].body));

describe('createChat', () => {
  it('names the missing setting', () => {
    expect(() => createChat({ ...env, ALIBABA_CHAT_MODEL: '' })).toThrow('ALIBABA_CHAT_MODEL not found in .env');
  });

  it('retries network errors 3 times', async () => {
    const fetchImpl = vi.fn(async () => { throw new TypeError('fetch failed'); });
    const chat = createChat(env, { fetchImpl, retryDelayMs: 0 });
    await expect(chat('s', 'u')).rejects.toThrow('fetch failed after 3 attempts');
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('does not retry HTTP errors', async () => {
    const fetchImpl = vi.fn(async () => new Response('no', { status: 401 }));
    await expect(createChat(env, { fetchImpl })('s', 'u')).rejects.toThrow('Chat request failed (401): no');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('gives a tool error back to the model', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(reply(toolCall))
      .mockResolvedValueOnce(reply({ content: 'done' }));
    await expect(createChat(env, { tools: true, fetchImpl })('s', 'u')).resolves.toBe('done');
    expect(bodies(fetchImpl)[1].messages.at(-1).content).toMatch(/not allowed/);
  });

  it('asks for a final answer without tools after maxIterations tool calls', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(reply(toolCall))
      .mockResolvedValueOnce(reply(toolCall))
      .mockResolvedValueOnce(reply({ content: 'done' }));
    const chat = createChat(env, { tools: true, maxIterations: 2, fetchImpl });
    await expect(chat('s', 'u')).resolves.toBe('done');
    expect(bodies(fetchImpl)[2].tools).toBeUndefined();
  });

  it('fails when the model asks for tools after the final round', async () => {
    const fetchImpl = vi.fn(async () => reply(toolCall));
    const chat = createChat(env, { tools: true, maxIterations: 1, fetchImpl });
    await expect(chat('s', 'u')).rejects.toThrow('after the final round');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});
