/**
 * Ordered same-logical-model text completion for official pipelines.
 * Caller passes already-filtered bindings — never silent cross-model swap.
 */

import { createOpenRouterTextProvider } from './openrouter';
import { createRunwareTextProvider } from './runware';
import {
  createWorkersAiTextProvider,
  type WorkersAiRunBinding,
} from './workers-ai';
import {
  resolveWorkersAiInferenceMode,
  workersAiInferenceEnabled,
  workersAiInferenceEnforced,
  type WorkersAiInferenceMode,
} from '../workers-ai-mode';
import { OFFICIAL_TEXT_MAX_OUTPUT_TOKENS } from './official-text-rules';
import type {
  TextInferenceCompletion,
  TextInferenceMessage,
  TextInferenceProvider,
  TextProviderName,
} from './types';

export type CatalogTextBinding = {
  provider: string;
  provider_model_id: string;
  priority?: number;
  cost_basis_usd_per_m_prompt?: number;
  [key: string]: unknown;
};

export type CatalogTextCompleteInput = {
  /** Same-logical-model bindings only (caller-filtered). Tried by priority ASC. */
  bindings: CatalogTextBinding[];
  systemPrompt?: string;
  messages: TextInferenceMessage[];
  maxOutputTokens?: number;
  temperature?: number;
  openRouterApiKey?: string;
  runwareApiKey?: string;
  workersAi?: WorkersAiRunBinding;
  workersAiInferenceMode?: WorkersAiInferenceMode | string;
  fetchImpl?: typeof fetch;
  referer?: string;
  signal?: AbortSignal;
};

export type CatalogTextCompleteResult = TextInferenceCompletion & {
  attempted: Array<{ provider: string; provider_model_id: string; error?: string }>;
};

function orderBindings(bindings: CatalogTextBinding[]): CatalogTextBinding[] {
  return [...bindings].sort((a, b) => {
    const pa = typeof a.priority === 'number' ? a.priority : 99;
    const pb = typeof b.priority === 'number' ? b.priority : 99;
    if (pa !== pb) return pa - pb;
    const ca =
      typeof a.cost_basis_usd_per_m_prompt === 'number'
        ? a.cost_basis_usd_per_m_prompt
        : Number.POSITIVE_INFINITY;
    const cb =
      typeof b.cost_basis_usd_per_m_prompt === 'number'
        ? b.cost_basis_usd_per_m_prompt
        : Number.POSITIVE_INFINITY;
    return ca - cb;
  });
}

function resolveAdapter(
  provider: string,
  input: CatalogTextCompleteInput,
): TextInferenceProvider | null {
  const name = provider.toLowerCase() as TextProviderName | string;
  if (name === 'workers-ai') {
    if (!input.workersAi) return null;
    return createWorkersAiTextProvider({ ai: input.workersAi });
  }
  if (name === 'openrouter') {
    if (!input.openRouterApiKey) return null;
    return createOpenRouterTextProvider({
      apiKey: input.openRouterApiKey,
      fetchImpl: input.fetchImpl,
      referer: input.referer,
    });
  }
  if (name === 'runware') {
    if (!input.runwareApiKey) return null;
    return createRunwareTextProvider({
      apiKey: input.runwareApiKey,
      fetchImpl: input.fetchImpl,
    });
  }
  return null;
}

/** True when at least one non-CF text binding can produce a result. */
export function hasNonWorkersAiBinding(
  bindings: CatalogTextBinding[] | null | undefined,
): boolean {
  return (
    Array.isArray(bindings) &&
    bindings.some(
      (b) =>
        (b.provider || '').toLowerCase() !== 'workers-ai' &&
        Boolean(b?.provider_model_id),
    )
  );
}

/**
 * Try bindings in priority order. Same logical model only.
 *
 * workers-ai:
 * - enforce: call and accept
 * - shadow + dual-bind: call for latency, then continue to non-CF primary
 * - off + dual-bind: skip CF
 * - CF-only official SKUs (glm-4.7-flash): accept CF even in off/shadow —
 *   otherwise official text crews hard-fail (no same-logical OpenRouter twin).
 */
export async function completeCatalogText(
  input: CatalogTextCompleteInput,
): Promise<CatalogTextCompleteResult> {
  const mode = resolveWorkersAiInferenceMode(
    typeof input.workersAiInferenceMode === 'string'
      ? input.workersAiInferenceMode
      : undefined,
  );
  const ordered = orderBindings(input.bindings ?? []);
  const attempted: CatalogTextCompleteResult['attempted'] = [];
  const dualBind = hasNonWorkersAiBinding(ordered);

  if (!ordered.length) {
    throw new Error('CATALOG_TEXT_BINDINGS_MISSING');
  }

  for (const binding of ordered) {
    const provider = (binding.provider || '').toLowerCase();
    const modelId = binding.provider_model_id?.trim();
    if (!modelId) {
      attempted.push({
        provider,
        provider_model_id: '',
        error: 'PROVIDER_MODEL_ID_MISSING',
      });
      continue;
    }

    if (provider === 'workers-ai') {
      const mayCallCf = workersAiInferenceEnabled(mode) || !dualBind;
      if (!mayCallCf) {
        attempted.push({
          provider,
          provider_model_id: modelId,
          error: 'WORKERS_AI_INFERENCE_OFF',
        });
        continue;
      }
      if (!input.workersAi) {
        attempted.push({
          provider,
          provider_model_id: modelId,
          error: 'WORKERS_AI_BINDING_MISSING',
        });
        continue;
      }
    }

    const adapter = resolveAdapter(provider, input);
    if (!adapter) {
      attempted.push({
        provider,
        provider_model_id: modelId,
        error: 'ADAPTER_UNAVAILABLE',
      });
      continue;
    }

    try {
      const result = await adapter.complete({
        model: modelId,
        systemPrompt: input.systemPrompt,
        messages: input.messages,
        maxOutputTokens: input.maxOutputTokens ?? OFFICIAL_TEXT_MAX_OUTPUT_TOKENS,
        temperature: input.temperature,
        signal: input.signal,
      });
      attempted.push({ provider, provider_model_id: modelId });

      // shadow + dual-bind: CF telemetry only; keep non-CF as the accepted result.
      // CF-only official workers must accept CF or the step has nowhere to go.
      if (
        provider === 'workers-ai' &&
        !workersAiInferenceEnforced(mode) &&
        dualBind
      ) {
        continue;
      }

      return { ...result, attempted };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      attempted.push({ provider, provider_model_id: modelId, error: message });
      continue;
    }
  }

  const detail = attempted
    .map(
      (a) =>
        `${a.provider}:${a.provider_model_id}${a.error ? `(${a.error})` : ''}`,
    )
    .join(', ');
  throw new Error(`CATALOG_TEXT_ALL_FAILED:[${detail}]`);
}

/** True when caller supplied usable text bindings (prefer helper over legacy hardcodes). */
export function hasCatalogTextBindings(
  bindings: CatalogTextBinding[] | null | undefined,
): boolean {
  return Array.isArray(bindings) && bindings.some((b) => Boolean(b?.provider_model_id));
}

/** Official document-text SKU — same logical model as Grill / catalog glm clerks. */
export const OFFICIAL_WORKERS_AI_TEXT_MODEL = '@cf/zai-org/glm-4.7-flash';

export const OFFICIAL_WORKERS_AI_TEXT_BINDING: CatalogTextBinding = {
  provider: 'workers-ai',
  provider_model_id: OFFICIAL_WORKERS_AI_TEXT_MODEL,
  priority: 1,
};

/**
 * Prefer Quote/catalog bindings. If none, use official Workers AI glm when
 * `env.AI` is present — every text family, not PDF-only. Never invent a
 * non-CF twin (ADR-0008).
 */
export function resolvePipelineTextBindings(
  bindings: CatalogTextBinding[] | null | undefined,
  workersAi?: WorkersAiRunBinding,
): CatalogTextBinding[] | undefined {
  if (hasCatalogTextBindings(bindings)) return bindings ?? undefined;
  if (workersAi) return [OFFICIAL_WORKERS_AI_TEXT_BINDING];
  return undefined;
}
