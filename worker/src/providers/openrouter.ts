import { emitProviderEvent } from '../telemetry/provider-events';

export interface OpenRouterMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface OpenRouterChatRequest {
  apiKey: string;
  model: string;
  messages: OpenRouterMessage[];
  max_tokens?: number;
  temperature?: number;
  /** Prefer json_object for structured planners. */
  response_format?: { type: 'json_object' };
  /** Optional site headers for OpenRouter rankings. */
  referer?: string;
  title?: string;
  /** Injected for tests. */
  fetchImpl?: typeof fetch;
  /** AbortSignal — callers must abort on attempt timeout. */
  signal?: AbortSignal;
}

export interface OpenRouterChatResult {
  text: string;
  input_tokens: number;
  output_tokens: number;
  model: string;
  provider: 'openrouter';
  raw_id?: string;
}

export class OpenRouterError extends Error {
  readonly status: number;
  readonly body: string;

  constructor(status: number, body: string) {
    super(`OpenRouter HTTP ${status}: ${body.slice(0, 400)}`);
    this.name = 'OpenRouterError';
    this.status = status;
    this.body = body;
  }
}

/**
 * Minimal OpenRouter chat completions client (Workers `fetch`).
 * Server-side only — never call from client.
 */
export async function openRouterChatCompletion(
  req: OpenRouterChatRequest,
): Promise<OpenRouterChatResult> {
  const fetchImpl = req.fetchImpl ?? fetch;
  const res = await fetchImpl('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${req.apiKey}`,
      'Content-Type': 'application/json',
      ...(req.referer ? { 'HTTP-Referer': req.referer } : {}),
      ...(req.title ? { 'X-Title': req.title } : { 'X-Title': 'btai.work' }),
    },
    body: JSON.stringify({
      model: req.model,
      messages: req.messages,
      max_tokens: req.max_tokens ?? 2048,
      temperature: req.temperature ?? 0.4,
      ...(req.response_format ? { response_format: req.response_format } : {}),
    }),
    ...(req.signal ? { signal: req.signal } : {}),
  });

  const bodyText = await res.text();
  if (!res.ok) {
    if (res.status === 429) {
      emitProviderEvent({ kind: 'HTTP_429', provider: 'openrouter', signal: 'rate_limit', status: res.status });
    } else if (res.status >= 500) {
      emitProviderEvent({ kind: 'HTTP_5XX', provider: 'openrouter', signal: 'server_error', status: res.status });
    }
    throw new OpenRouterError(res.status, bodyText);
  }

  let json: {
    id?: string;
    model?: string;
    choices?: Array<{ message?: { content?: string | null } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  try {
    json = JSON.parse(bodyText) as typeof json;
  } catch {
    throw new OpenRouterError(res.status, `invalid JSON: ${bodyText.slice(0, 200)}`);
  }

  const text = json.choices?.[0]?.message?.content?.trim() ?? '';
  if (!text) {
    throw new OpenRouterError(res.status, 'empty completion content');
  }

  return {
    text,
    input_tokens: Number(json.usage?.prompt_tokens) || 0,
    output_tokens: Number(json.usage?.completion_tokens) || 0,
    model: json.model ?? req.model,
    provider: 'openrouter',
    raw_id: json.id,
  };
}
