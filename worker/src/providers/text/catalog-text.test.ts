import { describe, expect, it, vi } from 'vitest';
import { completeCatalogText, hasCatalogTextBindings } from './catalog-text';

describe('completeCatalogText', () => {
  it('hasCatalogTextBindings detects usable bindings', () => {
    expect(hasCatalogTextBindings(undefined)).toBe(false);
    expect(hasCatalogTextBindings([])).toBe(false);
    expect(
      hasCatalogTextBindings([
        { provider: 'workers-ai', provider_model_id: '@cf/zai-org/glm-4.7-flash', priority: 1 },
      ]),
    ).toBe(true);
  });

  it('tries bindings by priority and returns first success', async () => {
    const ai = {
      run: vi.fn(async () => ({ response: 'from-cf', usage: { prompt_tokens: 3, completion_tokens: 2 } })),
    };
    const result = await completeCatalogText({
      bindings: [
        {
          provider: 'workers-ai',
          provider_model_id: '@cf/zai-org/glm-4.7-flash',
          priority: 1,
        },
        {
          provider: 'runware',
          provider_model_id: 'deepseek:v4@flash',
          priority: 2,
        },
      ],
      messages: [{ role: 'user', content: 'hi' }],
      workersAi: ai,
      workersAiInferenceMode: 'enforce',
      runwareApiKey: 'rw-key',
    });
    expect(result.text).toBe('from-cf');
    expect(result.provider).toBe('workers-ai');
    expect(ai.run).toHaveBeenCalledOnce();
  });

  it('skips workers-ai when inference mode is off and uses next binding', async () => {
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as Array<Record<string, unknown>>;
      return new Response(
        JSON.stringify({
          data: [{ taskUUID: body[0]?.taskUUID, text: 'from-runware', usage: {} }],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const result = await completeCatalogText({
      bindings: [
        {
          provider: 'workers-ai',
          provider_model_id: '@cf/zai-org/glm-4.7-flash',
          priority: 1,
        },
        {
          provider: 'runware',
          provider_model_id: 'deepseek:v4@flash',
          priority: 2,
        },
      ],
      messages: [{ role: 'user', content: 'hi' }],
      workersAiInferenceMode: 'off',
      runwareApiKey: 'rw-key',
      fetchImpl,
    });
    expect(result.provider).toBe('runware');
    expect(result.text).toContain('from-runware');
  });

  it('accepts workers-ai for CF-only official SKUs even when inference mode is off', async () => {
    const ai = {
      run: vi.fn(async () => ({
        response: 'from-cf-only',
        usage: { prompt_tokens: 3, completion_tokens: 2 },
      })),
    };
    const result = await completeCatalogText({
      bindings: [
        {
          provider: 'workers-ai',
          provider_model_id: '@cf/zai-org/glm-4.7-flash',
          priority: 1,
        },
      ],
      messages: [{ role: 'user', content: 'hi' }],
      workersAi: ai,
      workersAiInferenceMode: 'off',
    });
    expect(result.text).toBe('from-cf-only');
    expect(result.provider).toBe('workers-ai');
  });

  it('accepts workers-ai for CF-only SKUs in shadow (no non-CF twin to fall through to)', async () => {
    const ai = {
      run: vi.fn(async () => ({
        response: 'from-cf-shadow',
        usage: { prompt_tokens: 1, completion_tokens: 1 },
      })),
    };
    const result = await completeCatalogText({
      bindings: [
        {
          provider: 'workers-ai',
          provider_model_id: '@cf/zai-org/glm-4.7-flash',
          priority: 1,
        },
      ],
      messages: [{ role: 'user', content: 'hi' }],
      workersAi: ai,
      workersAiInferenceMode: 'shadow',
    });
    expect(result.provider).toBe('workers-ai');
    expect(result.text).toBe('from-cf-shadow');
  });

  it('throws with attempted list when all fail', async () => {
    await expect(
      completeCatalogText({
        bindings: [
          {
            provider: 'workers-ai',
            provider_model_id: '@cf/zai-org/glm-4.7-flash',
            priority: 1,
          },
        ],
        messages: [{ role: 'user', content: 'hi' }],
        workersAiInferenceMode: 'enforce',
        // no workersAi binding
      }),
    ).rejects.toThrow(/CATALOG_TEXT_ALL_FAILED.*WORKERS_AI_BINDING_MISSING/);
  });
});
