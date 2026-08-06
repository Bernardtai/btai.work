import { describe, expect, it, vi } from 'vitest';
import { createOpenRouterTextProvider } from './openrouter';
import { createRunwareTextProvider } from './runware';
import { createLiveProviderRegistry } from '../registry';
import { TextProviderError } from './openrouter';

describe('text providers', () => {
  it('OpenRouterTextProvider maps 404 to http_404_model_or_policy', async () => {
    const fetchImpl = vi.fn(async () =>
      new Response('{"error":"not found"}', { status: 404 }),
    );
    const provider = createOpenRouterTextProvider({
      apiKey: 'test-key',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await expect(
      provider.complete({
        model: 'deepseek/deepseek-v4-flash-0731',
        messages: [{ role: 'user', content: 'hi' }],
      }),
    ).rejects.toMatchObject({
      outcome: 'http_404_model_or_policy',
      httpStatus: 404,
    });
  });

  it('OpenRouterTextProvider aborts on signal', async () => {
    const controller = new AbortController();
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      expect(init?.signal).toBe(controller.signal);
      controller.abort();
      const err = new Error('The operation was aborted');
      err.name = 'AbortError';
      throw err;
    });
    const provider = createOpenRouterTextProvider({
      apiKey: 'test-key',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await expect(
      provider.complete({
        model: 'deepseek/deepseek-v4-flash-0731',
        messages: [{ role: 'user', content: 'hi' }],
        signal: controller.signal,
      }),
    ).rejects.toBeInstanceOf(TextProviderError);
  });

  it('RunwareTextProvider sends textInference without image + parses usage/cost', async () => {
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as Array<Record<string, unknown>>;
      expect(body[0]?.taskType).toBe('textInference');
      expect(body[0]?.model).toBe('deepseek:v4@flash');
      expect(body[0]?.inputs).toBeUndefined();
      expect(body[0]?.outputFormat).toBe('json');
      expect(body[0]?.jsonSchema).toMatchObject({ name: 'planner_response' });
      expect(body[0]?.includeUsage).toBe(true);
      expect((body[0]?.settings as Record<string, unknown>)?.systemPrompt).toBe('sys');
      return new Response(
        JSON.stringify({
          data: [
            {
              taskUUID: body[0]?.taskUUID,
              text: '{"kind":"ok"}',
              usage: { promptTokens: 10, completionTokens: 5 },
              cost: 0.0001,
            },
          ],
        }),
        { status: 200 },
      );
    });
    const provider = createRunwareTextProvider({
      apiKey: 'rw-key',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const result = await provider.complete({
      model: 'deepseek:v4@flash',
      systemPrompt: 'sys',
      messages: [{ role: 'user', content: 'hi' }],
      jsonSchema: { type: 'object' },
    });
    expect(result.text).toContain('ok');
    expect(result.provider).toBe('runware');
    expect(result.inputTokens).toBe(10);
    expect(result.outputTokens).toBe(5);
    expect(result.costUsd).toBe(0.0001);
  });

  it('createLiveProviderRegistry routes provider=runware to Runware mock endpoint', async () => {
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as Array<Record<string, unknown>>;
      expect(body[0]?.taskType).toBe('textInference');
      expect(body[0]?.model).toBe('deepseek:v4@flash');
      return new Response(
        JSON.stringify({
          data: [{ taskUUID: body[0]?.taskUUID, text: 'from-runware', usage: {} }],
        }),
        { status: 200 },
      );
    });
    const registry = createLiveProviderRegistry({
      runwareApiKey: 'rw',
      openRouterApiKey: 'or',
      allowMockTextFallback: false,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const result = await registry.executeText({
      provider: 'runware',
      provider_model_id: 'deepseek:v4@flash',
      model_route: 'lm.deepseek-v4-flash',
      user_text: 'hello',
    });
    expect(result.text).toBe('from-runware');
    expect(result.usage.provider).toBe('runware');
    expect(fetchImpl).toHaveBeenCalled();
    // Must not hit OpenRouter
    const urls = fetchImpl.mock.calls.map((c) => String(c[0]));
    expect(urls.every((u) => !u.includes('openrouter'))).toBe(true);
  });
});
