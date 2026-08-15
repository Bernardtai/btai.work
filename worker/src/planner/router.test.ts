import { extractBriefFromUserText } from './test-fixtures/keyword-intent';
import { describe, expect, it } from 'vitest';
import { createMemoryAttemptSink } from './attempts';
import { createAssistantPlanner, PlannerUnavailableError } from './openrouter-planner';
import { createPlannerRouter } from './router';
import type { TextInferenceProvider } from '../providers/text/types';
import { TextProviderError } from '../providers/text/openrouter';
import { applyChoiceToBrief, emptyBrief } from './session-brief';

function mockProvider(
  provider: 'openrouter' | 'runware' | 'workers-ai',
  impl: TextInferenceProvider['complete'],
): TextInferenceProvider {
  return { provider, complete: impl };
}

describe('PlannerRouter', () => {
  it('Workers AI failure → Runware success; exactly 2 network attempts recorded', async () => {
    const sink = createMemoryAttemptSink();
    let calls = 0;
    const router = createPlannerRouter({
      primary: {
        provider: 'workers-ai',
        provider_model_id: '@cf/zai-org/glm-4.7-flash',
        adapter: mockProvider('workers-ai', async () => {
          calls += 1;
          throw new TextProviderError('http_429_rate_limit', 'capacity', {
            httpStatus: 429 });
        }) },
      fallback: {
        provider: 'runware',
        provider_model_id: 'deepseek:v4@flash',
        adapter: mockProvider('runware', async () => {
          calls += 1;
          return {
            text: '{"kind":"need_clarification","question":"主題？","questions":["主題？"],"build_crew_cta":false}',
            provider: 'runware',
            model: 'deepseek:v4@flash',
            inputTokens: 3,
            outputTokens: 4,
            costUsd: 0.00001 };
        }) },
      sink });

    const result = await router.completeStructured({
      operation: 'turn',
      systemPrompt: 'sys',
      messages: [{ role: 'user', content: 'hi' }],
      maxOutputTokens: 768,
      parse: (text) => JSON.parse(text) });

    expect(result.ok).toBe(true);
    expect(calls).toBe(2);
    expect(sink.attempts).toHaveLength(2);
    expect(sink.attempts[0]?.outcome).toBe('http_429_rate_limit');
    expect(sink.attempts[0]?.provider).toBe('workers-ai');
    expect(sink.attempts[1]?.outcome).toBe('success');
    expect(sink.attempts[1]?.provider).toBe('runware');
  });

  it('turn operation passes enableThinking=false to the adapter', async () => {
    let seen: boolean | undefined;
    const router = createPlannerRouter({
      primary: {
        provider: 'workers-ai',
        provider_model_id: '@cf/zai-org/glm-4.7-flash',
        adapter: mockProvider('workers-ai', async (request) => {
          seen = request.enableThinking;
          return {
            text: '{"kind":"need_clarification","question":"主題？","questions":["主題？"],"build_crew_cta":false}',
            provider: 'workers-ai',
            model: '@cf/zai-org/glm-4.7-flash',
          };
        }),
      },
      fallback: {
        provider: 'runware',
        provider_model_id: 'deepseek:v4@flash',
        adapter: mockProvider('runware', async () => {
          throw new TextProviderError('timeout', 'unused');
        }),
      },
    });
    const result = await router.completeStructured({
      operation: 'turn',
      systemPrompt: 'sys',
      messages: [{ role: 'user', content: 'hi' }],
      maxOutputTokens: 384,
      parse: (text) => JSON.parse(text),
    });
    expect(result.ok).toBe(true);
    expect(seen).toBe(false);
  });

  it('both providers fail → exactly 2 attempts, PLANNER_UNAVAILABLE', async () => {
    const sink = createMemoryAttemptSink();
    const router = createPlannerRouter({
      primary: {
        provider: 'workers-ai',
        provider_model_id: '@cf/zai-org/glm-4.7-flash',
        adapter: mockProvider('workers-ai', async () => {
          throw new TextProviderError('http_403_policy_or_region', 'forbidden', {
            httpStatus: 403 });
        }) },
      fallback: {
        provider: 'runware',
        provider_model_id: 'deepseek:v4@flash',
        adapter: mockProvider('runware', async () => {
          throw new TextProviderError('timeout', 'timed out');
        }) },
      sink });

    const result = await router.completeStructured({
      operation: 'turn',
      systemPrompt: 'sys',
      messages: [{ role: 'user', content: 'hi' }],
      maxOutputTokens: 768,
      parse: () => null });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe('PLANNER_UNAVAILABLE');
    expect(sink.attempts).toHaveLength(2);
  });

  it('schema_invalid on Workers AI primary triggers Runware fallback', async () => {
    const sink = createMemoryAttemptSink();
    const router = createPlannerRouter({
      primary: {
        provider: 'workers-ai',
        provider_model_id: '@cf/zai-org/glm-4.7-flash',
        adapter: mockProvider('workers-ai', async () => ({
          text: '{"kind":"wrong"}',
          provider: 'workers-ai',
          model: 'x' })) },
      fallback: {
        provider: 'runware',
        provider_model_id: 'deepseek:v4@flash',
        adapter: mockProvider('runware', async () => ({
          text: '{"ok":true}',
          provider: 'runware',
          model: 'deepseek:v4@flash' })) },
      sink });

    const result = await router.completeStructured({
      operation: 'draft',
      systemPrompt: 'sys',
      messages: [{ role: 'user', content: 'hi' }],
      maxOutputTokens: 1536,
      parse: (text) => {
        const j = JSON.parse(text) as { ok?: boolean };
        return j.ok ? j : null;
      } });
    expect(result.ok).toBe(true);
    expect(sink.attempts[0]?.outcome).toBe('schema_invalid');
    expect(sink.attempts[0]?.provider).toBe('workers-ai');
    expect(sink.attempts[1]?.outcome).toBe('success');
  });
});

describe('createAssistantPlanner provider failure', () => {
  it('throws PlannerUnavailableError instead of safeClarification', async () => {
    const planner = createAssistantPlanner({
      workersAiProvider: mockProvider('workers-ai', async () => {
        throw new TextProviderError('http_404_model_or_policy', '404', { httpStatus: 404 });
      }),
      runwareProvider: mockProvider('runware', async () => {
        throw new TextProviderError('http_5xx_provider', '500', { httpStatus: 500 });
      }) });
    await expect(
      planner.runTurn({ userText: '研究螢光蛙', history: [] }),
    ).rejects.toBeInstanceOf(PlannerUnavailableError);
  });
});

describe('choice / brief overrides', () => {
  it('choice_id pdf overwrites prior image deliverable', () => {
    const prev = { ...emptyBrief(), deliverable: 'image', content_topic: '螢光蛙' };
    const next = applyChoiceToBrief(prev, 'deliverable', 'pdf', '圖文 PDF');
    expect(next?.deliverable).toBe('pdf');
  });

  it('explicit 圖文 PDF text overwrites image heuristic', () => {
    const prev = { ...emptyBrief(), deliverable: 'image', content_topic: '螢光蛙研究' };
    const next = extractBriefFromUserText('改成圖文 PDF', prev);
    expect(next.deliverable).toBe('pdf');
    expect(next.style_media).toMatch(/插圖/);
  });

  it('docx choice sets document deliverable', () => {
    const next = applyChoiceToBrief(emptyBrief(), 'deliverable', 'docx');
    expect(next?.deliverable).toBe('docx');
  });

  it('incompatible choice_id returns null', () => {
    expect(applyChoiceToBrief(emptyBrief(), 'confirm', 'pdf')).toBeNull();
  });
});
