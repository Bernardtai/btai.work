import {
  OpenRouterError,
  openRouterChatCompletion,
} from '../openrouter';
import {
  classifyHttpStatus,
  isAbortError,
  type TextInferenceCompletion,
  type TextInferenceProvider,
  type TextInferenceRequest,
} from './types';

export type OpenRouterTextProviderOptions = {
  apiKey: string;
  referer?: string;
  title?: string;
  fetchImpl?: typeof fetch;
};

export class TextProviderError extends Error {
  readonly outcome: import('./types').PlannerAttemptOutcome;
  readonly httpStatus?: number;
  readonly providerErrorCode?: string;

  constructor(
    outcome: import('./types').PlannerAttemptOutcome,
    message: string,
    opts: { httpStatus?: number; providerErrorCode?: string; cause?: unknown } = {},
  ) {
    super(message, opts.cause !== undefined ? { cause: opts.cause } : undefined);
    this.name = 'TextProviderError';
    this.outcome = outcome;
    this.httpStatus = opts.httpStatus;
    this.providerErrorCode = opts.providerErrorCode;
  }
}

export function createOpenRouterTextProvider(
  opts: OpenRouterTextProviderOptions,
): TextInferenceProvider {
  return {
    provider: 'openrouter',
    async complete(request: TextInferenceRequest): Promise<TextInferenceCompletion> {
      try {
        const result = await openRouterChatCompletion({
          apiKey: opts.apiKey,
          model: request.model,
          messages: [
            ...(request.systemPrompt
              ? [{ role: 'system' as const, content: request.systemPrompt }]
              : []),
            ...request.messages.map((m) => ({
              role: m.role,
              content: m.content,
            })),
          ],
          max_tokens: request.maxOutputTokens,
          temperature: request.temperature,
          response_format: request.jsonSchema
            ? { type: 'json_object' }
            : undefined,
          referer: opts.referer,
          title: opts.title ?? 'btai.work',
          fetchImpl: opts.fetchImpl,
          signal: request.signal,
        });

        if (!result.text.trim()) {
          throw new TextProviderError('empty_response', 'OpenRouter empty completion');
        }

        return {
          text: result.text,
          provider: 'openrouter',
          model: result.model,
          inputTokens: result.input_tokens,
          outputTokens: result.output_tokens,
          providerRequestId: result.raw_id,
        };
      } catch (error) {
        if (error instanceof TextProviderError) throw error;
        if (isAbortError(error)) {
          throw new TextProviderError('timeout', 'OpenRouter request timed out', {
            cause: error,
          });
        }
        if (error instanceof OpenRouterError) {
          const body = error.body ?? '';
          if (/invalid JSON/i.test(body) || error.message.includes('invalid JSON')) {
            throw new TextProviderError('transport_invalid_json', error.message, {
              httpStatus: error.status,
              cause: error,
            });
          }
          if (/empty completion/i.test(error.message)) {
            throw new TextProviderError('empty_response', error.message, {
              httpStatus: error.status,
              cause: error,
            });
          }
          throw new TextProviderError(classifyHttpStatus(error.status), error.message, {
            httpStatus: error.status,
            cause: error,
          });
        }
        throw new TextProviderError(
          'network_error',
          error instanceof Error ? error.message : String(error),
          { cause: error },
        );
      }
    },
  };
}
