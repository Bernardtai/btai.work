/**
 * Cloudflare Workers AI text adapter (`env.AI.run`).
 * Classifies 429/3040 capacity, 401/10000 auth, 5035 paid-required, 5xx.
 */

import {
  classifyHttpStatus,
  isAbortError,
  type TextInferenceCompletion,
  type TextInferenceProvider,
  type TextInferenceRequest,
} from './types';
import { TextProviderError } from './openrouter';

/** Minimal surface of Workers AI binding for chat/completions-style models. */
export type WorkersAiRunBinding = {
  run(
    model: string,
    input: Record<string, unknown>,
    options?: { signal?: AbortSignal; gateway?: { id: string } },
  ): Promise<unknown>;
};

export type WorkersAiTextProviderOptions = {
  ai: WorkersAiRunBinding;
  /** Optional cost estimate USD/M tokens for usage reporting (catalog bake-in). */
  costUsdPerMPrompt?: number;
  costUsdPerMCompletion?: number;
};

type ChatMessage = { role: string; content: string };

function extractText(raw: unknown): string {
  if (!raw || typeof raw !== 'object') {
    if (typeof raw === 'string') return raw;
    return '';
  }
  const o = raw as Record<string, unknown>;
  if (typeof o.response === 'string') return o.response;
  if (typeof o.text === 'string') return o.text;
  if (Array.isArray(o.output)) {
    const parts: string[] = [];
    for (const item of o.output) {
      if (!item || typeof item !== 'object') continue;
      const content = (item as { content?: unknown }).content;
      if (typeof content === 'string') parts.push(content);
      else if (Array.isArray(content)) {
        for (const c of content) {
          if (c && typeof c === 'object' && typeof (c as { text?: string }).text === 'string') {
            parts.push((c as { text: string }).text);
          }
        }
      }
    }
    if (parts.length) return parts.join('');
  }
  if (Array.isArray(o.choices)) {
    const first = o.choices[0] as
      | {
          message?: {
            content?: string | null;
            reasoning_content?: string | null;
            reasoning?: string | null;
          };
          text?: string;
        }
      | undefined;
    const msg = first?.message;
    if (msg?.content && typeof msg.content === 'string' && msg.content.trim()) {
      return msg.content;
    }
    // glm / gpt-oss reasoning models may spend short budgets on reasoning_content.
    if (msg?.reasoning_content && typeof msg.reasoning_content === 'string') {
      return msg.reasoning_content;
    }
    if (msg?.reasoning && typeof msg.reasoning === 'string') {
      return msg.reasoning;
    }
    if (typeof first?.text === 'string') return first.text;
  }
  return '';
}

function extractUsage(raw: unknown): {
  inputTokens?: number;
  outputTokens?: number;
} {
  if (!raw || typeof raw !== 'object') return {};
  const o = raw as Record<string, unknown>;
  const usage = (o.usage ?? o) as Record<string, unknown>;
  const input =
    Number(usage.prompt_tokens ?? usage.input_tokens ?? usage.promptTokens) || undefined;
  const output =
    Number(usage.completion_tokens ?? usage.output_tokens ?? usage.completionTokens) ||
    undefined;
  return {
    inputTokens: input && input > 0 ? input : undefined,
    outputTokens: output && output > 0 ? output : undefined,
  };
}

/**
 * Hard cap for `env.AI.run` max_tokens. Catalog glm workers inherited 8192 from
 * OpenRouter twins; that budget on a reasoning model stalls a single clerk step.
 *
 * 1024 was a Cycle-3 speed clamp and truncates compose_document bodies into a
 * 2-page stub. 2560 is enough for a short research report (title / TOC /
 * abstract / ≥3 body sections, ~4 A4) while staying far below the stall budget.
 * Grill/planner still request 384–1536 and stay at the requested amount.
 */
export const WORKERS_AI_MAX_OUTPUT_TOKENS = 2560;

/** Fail closed if the remote AI binding hangs (wrangler proxy / capacity). */
export const WORKERS_AI_COMPLETE_TIMEOUT_MS = 45_000;

export function clampWorkersAiMaxTokens(requested?: number): number {
  const n =
    typeof requested === 'number' && Number.isFinite(requested) && requested > 0
      ? Math.floor(requested)
      : WORKERS_AI_MAX_OUTPUT_TOKENS;
  return Math.min(n, WORKERS_AI_MAX_OUTPUT_TOKENS);
}

function classifyWorkersAiError(error: unknown): TextProviderError {
  if (error instanceof TextProviderError) return error;
  if (isAbortError(error)) {
    return new TextProviderError('timeout', 'Workers AI request timed out', { cause: error });
  }

  const message = error instanceof Error ? error.message : String(error);
  const anyErr = error as {
    status?: number;
    code?: number | string;
    error?: { code?: number | string; message?: string };
  };
  const status =
    typeof anyErr.status === 'number'
      ? anyErr.status
      : typeof (error as { response?: { status?: number } }).response?.status === 'number'
        ? (error as { response: { status: number } }).response.status
        : undefined;
  const codeRaw = anyErr.code ?? anyErr.error?.code;
  const code = codeRaw !== undefined ? String(codeRaw) : undefined;

  // Cloudflare Workers AI documented codes (final-approach §2.3).
  if (code === '10000' || status === 401 || /unauthorized|not authenticated|10000/i.test(message)) {
    return new TextProviderError('http_401_auth', `WORKERS_AI_AUTH:${message}`, {
      httpStatus: 401,
      providerErrorCode: code ?? '10000',
      cause: error,
    });
  }
  if (code === '3040' || code === '3036' || status === 429) {
    return new TextProviderError('http_429_rate_limit', message, {
      httpStatus: 429,
      providerErrorCode: code,
      cause: error,
    });
  }
  if (code === '5035') {
    return new TextProviderError(
      'http_403_policy_or_region',
      `WORKERS_AI_PAID_REQUIRED:${message}`,
      { httpStatus: 403, providerErrorCode: '5035', cause: error },
    );
  }
  if (code === '5018' || code === '7000' || code === '5006') {
    return new TextProviderError('http_4xx_request', message, {
      httpStatus: status ?? 400,
      providerErrorCode: code,
      cause: error,
    });
  }
  if (status !== undefined) {
    return new TextProviderError(classifyHttpStatus(status), message, {
      httpStatus: status,
      providerErrorCode: code,
      cause: error,
    });
  }
  return new TextProviderError('network_error', message, { cause: error });
}

export function createWorkersAiTextProvider(
  opts: WorkersAiTextProviderOptions,
): TextInferenceProvider {
  return {
    provider: 'workers-ai',
    async complete(request: TextInferenceRequest): Promise<TextInferenceCompletion> {
      const messages: ChatMessage[] = [];
      if (request.systemPrompt) {
        messages.push({ role: 'system', content: request.systemPrompt });
      }
      for (const m of request.messages) {
        messages.push({ role: m.role, content: m.content });
      }

      const input: Record<string, unknown> = {
        messages,
        max_tokens: clampWorkersAiMaxTokens(request.maxOutputTokens),
        // Per-call: planner turn passes false. Unspecified stays off (execute/draft unchanged).
        chat_template_kwargs: { enable_thinking: request.enableThinking === true },
        reasoning_effort: request.enableThinking === true ? 'medium' : 'low',
      };
      if (typeof request.temperature === 'number') {
        input.temperature = request.temperature;
      }
      // Do NOT set response_format=json_object for Workers AI glm / reasoning models:
      // short budgets are spent on reasoning_content and content stays null.
      // Rely on prompt + extractJsonObject (markdown fences OK).

      try {
        // Do not pass AbortSignal into env.AI.run — remote/platform-proxy AI bindings
        // cannot serialize non-POJO options ("Cannot stringify arbitrary non-POJOs").
        // Always race a wall timer: hung remote runs otherwise block the clerk step
        // until TASK_WALL (12 min) because Lane B setTimeout may not fire while
        // the binding waits.
        const runPromise = opts.ai.run(request.model, input);
        const raw = await new Promise<unknown>((resolve, reject) => {
          if (request.signal?.aborted) {
            reject(new TextProviderError('timeout', 'Workers AI request timed out'));
            return;
          }
          const timer = setTimeout(() => {
            reject(
              new TextProviderError(
                'timeout',
                `Workers AI exceeded ${WORKERS_AI_COMPLETE_TIMEOUT_MS / 1000}s`,
              ),
            );
          }, WORKERS_AI_COMPLETE_TIMEOUT_MS);
          const onAbort = () => {
            clearTimeout(timer);
            reject(new TextProviderError('timeout', 'Workers AI request timed out'));
          };
          request.signal?.addEventListener('abort', onAbort, { once: true });
          runPromise.then(
            (value) => {
              clearTimeout(timer);
              request.signal?.removeEventListener('abort', onAbort);
              resolve(value);
            },
            (err) => {
              clearTimeout(timer);
              request.signal?.removeEventListener('abort', onAbort);
              reject(err);
            },
          );
        });
        const text = extractText(raw).trim();
        if (!text) {
          throw new TextProviderError('empty_response', 'Workers AI empty completion');
        }
        const usage = extractUsage(raw);
        let costUsd: number | undefined;
        if (
          usage.inputTokens !== undefined &&
          opts.costUsdPerMPrompt !== undefined &&
          opts.costUsdPerMCompletion !== undefined
        ) {
          costUsd =
            (usage.inputTokens / 1_000_000) * opts.costUsdPerMPrompt +
            ((usage.outputTokens ?? 0) / 1_000_000) * opts.costUsdPerMCompletion;
        }
        return {
          text,
          provider: 'workers-ai',
          model: request.model,
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
          costUsd,
        };
      } catch (error) {
        throw classifyWorkersAiError(error);
      }
    },
  };
}

export function isWorkersAiAuthError(message: string): boolean {
  return /WORKERS_AI_AUTH|WORKERS_AI_BINDING_MISSING|10000|unauthorized/i.test(message);
}

export function isWorkersAiCapacityError(message: string): boolean {
  return /3040|3036|http_429|rate.?limit|out of capacity/i.test(message);
}
