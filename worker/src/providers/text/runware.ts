import { createRunwareClient, RunwareError } from '../runware';
import {
  classifyHttpStatus,
  isAbortError,
  type TextInferenceCompletion,
  type TextInferenceProvider,
  type TextInferenceRequest,
} from './types';
import { TextProviderError } from './openrouter';

export type RunwareTextProviderOptions = {
  apiKey: string;
  fetchImpl?: typeof fetch;
  apiBase?: string;
};

export function createRunwareTextProvider(
  opts: RunwareTextProviderOptions,
): TextInferenceProvider {
  const client = createRunwareClient({
    apiKey: opts.apiKey,
    fetchImpl: opts.fetchImpl,
    apiBase: opts.apiBase,
  });

  return {
    provider: 'runware',
    async complete(request: TextInferenceRequest): Promise<TextInferenceCompletion> {
      try {
        const result = await client.textInference({
          model: request.model,
          messages: request.messages,
          systemPrompt: request.systemPrompt,
          maxTokens: request.maxOutputTokens,
          temperature: request.temperature,
          jsonSchema: request.jsonSchema,
          signal: request.signal,
          taskUUID: crypto.randomUUID(),
        });

        if (!result.text.trim()) {
          throw new TextProviderError('empty_response', 'Runware empty textInference');
        }

        return {
          text: result.text,
          provider: 'runware',
          model: result.model,
          inputTokens: result.input_tokens,
          outputTokens: result.output_tokens,
          costUsd: result.cost,
          providerRequestId: result.taskUUID,
        };
      } catch (error) {
        if (error instanceof TextProviderError) throw error;
        if (isAbortError(error)) {
          throw new TextProviderError('timeout', 'Runware request timed out', {
            cause: error,
          });
        }
        if (error instanceof RunwareError) {
          if (error.status != null && error.message.includes('non-JSON')) {
            throw new TextProviderError('transport_invalid_json', error.message, {
              httpStatus: error.status,
              providerErrorCode: error.code,
              cause: error,
            });
          }
          if (error.status != null) {
            throw new TextProviderError(classifyHttpStatus(error.status), error.message, {
              httpStatus: error.status,
              providerErrorCode: error.code,
              cause: error,
            });
          }
          if (error.code === 'POLL_TIMEOUT' || /timeout/i.test(error.message)) {
            throw new TextProviderError('timeout', error.message, {
              providerErrorCode: error.code,
              cause: error,
            });
          }
          throw new TextProviderError('network_error', error.message, {
            providerErrorCode: error.code,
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
