import { describe, expect, it, vi } from 'vitest';
import { createWorkersAiTextProvider, isWorkersAiAuthError } from './workers-ai';
import { TextProviderError } from './openrouter';
import { createLiveProviderRegistry } from '../registry';

describe('Workers AI text provider', () => {
  it('extracts response text and usage from AI.run', async () => {
    const ai = {
      run: vi.fn(async () => ({
        response: 'OK from CF',
        usage: { prompt_tokens: 12, completion_tokens: 3 },
      })),
    };
    const provider = createWorkersAiTextProvider({ ai });
    const result = await provider.complete({
      model: '@cf/zai-org/glm-4.7-flash',
      messages: [{ role: 'user', content: 'hi' }],
      maxOutputTokens: 16,
    });
    expect(result.text).toBe('OK from CF');
    expect(result.provider).toBe('workers-ai');
    expect(result.inputTokens).toBe(12);
    expect(result.outputTokens).toBe(3);
    expect(ai.run).toHaveBeenCalledWith(
      '@cf/zai-org/glm-4.7-flash',
      expect.objectContaining({
        max_tokens: 16,
        chat_template_kwargs: { enable_thinking: false },
        reasoning_effort: 'low',
        messages: expect.arrayContaining([
          expect.objectContaining({ role: 'user', content: 'hi' }),
        ]),
      }),
    );
  });

  it('clamps catalog 8192 max_tokens down so reasoning glm cannot stall', async () => {
    const ai = {
      run: vi.fn(async () => ({ response: 'short page' })),
    };
    const provider = createWorkersAiTextProvider({ ai });
    await provider.complete({
      model: '@cf/zai-org/glm-4.7-flash',
      messages: [{ role: 'user', content: 'write a page' }],
      maxOutputTokens: 8192,
    });
    expect(ai.run).toHaveBeenCalledWith(
      '@cf/zai-org/glm-4.7-flash',
      expect.objectContaining({
        max_tokens: 2560,
        chat_template_kwargs: { enable_thinking: false },
      }),
    );
  });

  it('fails closed when AI.run hangs past the complete timeout', async () => {
    vi.useFakeTimers();
    const ai = { run: vi.fn(() => new Promise(() => {})) };
    const provider = createWorkersAiTextProvider({ ai });
    const pending = provider.complete({
      model: '@cf/zai-org/glm-4.7-flash',
      messages: [{ role: 'user', content: 'hi' }],
    });
    const expectation = expect(pending).rejects.toMatchObject({ outcome: 'timeout' });
    await vi.advanceTimersByTimeAsync(45_001);
    await expectation;
    vi.useRealTimers();
  });

  it('maps capacity 3040 / 429 to http_429_rate_limit', async () => {
    const err = Object.assign(new Error('Out of capacity'), { status: 429, code: 3040 });
    const ai = { run: vi.fn(async () => { throw err; }) };
    const provider = createWorkersAiTextProvider({ ai });
    await expect(
      provider.complete({
        model: '@cf/zai-org/glm-4.7-flash',
        messages: [{ role: 'user', content: 'hi' }],
      }),
    ).rejects.toMatchObject({
      outcome: 'http_429_rate_limit',
      httpStatus: 429,
      providerErrorCode: '3040',
    });
  });

  it('maps 401 / 10000 to WORKERS_AI_AUTH', async () => {
    const err = Object.assign(new Error('Authentication error'), {
      status: 401,
      code: 10000,
    });
    const ai = { run: vi.fn(async () => { throw err; }) };
    const provider = createWorkersAiTextProvider({ ai });
    await expect(
      provider.complete({
        model: '@cf/zai-org/glm-4.7-flash',
        messages: [{ role: 'user', content: 'hi' }],
      }),
    ).rejects.toBeInstanceOf(TextProviderError);
    try {
      await provider.complete({
        model: '@cf/zai-org/glm-4.7-flash',
        messages: [{ role: 'user', content: 'hi' }],
      });
    } catch (e) {
      expect(isWorkersAiAuthError((e as Error).message)).toBe(true);
    }
  });

  it('registry routes workers-ai when enforce + binding present', async () => {
    const ai = {
      run: vi.fn(async () => ({ response: 'from-cf', usage: { prompt_tokens: 1, completion_tokens: 1 } })),
    };
    const registry = createLiveProviderRegistry({
      workersAi: ai,
      workersAiInferenceMode: 'enforce',
      allowMockTextFallback: false,
    });
    const result = await registry.executeText({
      provider: 'workers-ai',
      provider_model_id: '@cf/zai-org/glm-4.7-flash',
      model_route: 'lm.glm-4.7-flash',
      user_text: 'hello',
    });
    expect(result.text).toBe('from-cf');
    expect(result.usage.provider).toBe('workers-ai');
  });

  it('registry fail-closes WORKERS_AI_BINDING_MISSING without mock', async () => {
    const registry = createLiveProviderRegistry({
      workersAiInferenceMode: 'enforce',
      allowMockTextFallback: false,
    });
    await expect(
      registry.executeText({
        provider: 'workers-ai',
        provider_model_id: '@cf/zai-org/glm-4.7-flash',
        model_route: 'lm.glm-4.7-flash',
        user_text: 'hello',
      }),
    ).rejects.toThrow(/WORKERS_AI_BINDING_MISSING/);
  });

  it('registry refuses workers-ai when inference mode is off', async () => {
    const ai = { run: vi.fn(async () => ({ response: 'x' })) };
    const registry = createLiveProviderRegistry({
      workersAi: ai,
      workersAiInferenceMode: 'off',
      allowMockTextFallback: false,
    });
    await expect(
      registry.executeText({
        provider: 'workers-ai',
        provider_model_id: '@cf/zai-org/glm-4.7-flash',
        model_route: 'lm.glm-4.7-flash',
        user_text: 'hello',
      }),
    ).rejects.toThrow(/WORKERS_AI_INFERENCE_OFF/);
  });

  it('falls back to reasoning_content when message.content is empty', async () => {
    const ai = {
      run: vi.fn(async () => ({
        choices: [
          {
            message: {
              content: null,
              reasoning_content:
                '{"kind":"need_clarification","questions":["主題？"],"build_crew_cta":false}',
            },
          },
        ],
        usage: { prompt_tokens: 5, completion_tokens: 20 },
      })),
    };
    const provider = createWorkersAiTextProvider({ ai });
    const result = await provider.complete({
      model: '@cf/zai-org/glm-4.7-flash',
      messages: [{ role: 'user', content: 'hi' }],
    });
    expect(result.text).toMatch(/need_clarification/);
  });
});
