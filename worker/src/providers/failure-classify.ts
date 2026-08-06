/**
 * Provider / T2I failure classification (execution-region × account × model).
 * Not filtered by browser user country.
 */

export {
  DESIGNER_PROMPT_SOFT_MAX,
  T2I_PROMPT_HARD_MAX,
} from '../planner/step-context';

export type ProviderFailureKind =
  | 'region_policy'
  | 'temporary_unavailable'
  | 'timeout'
  | 'config_content'
  | 'content_policy'
  | 'unknown';

export function classifyProviderFailure(
  message: string,
  opts?: { errorCode?: string; httpStatus?: number },
): ProviderFailureKind {
  const msg = message || '';
  const code = (opts?.errorCode || '').toUpperCase();
  const status = opts?.httpStatus;

  if (
    /positivePrompt.*(2|two).{0,20}3000|must be between 2 and 3000|prompt.{0,40}too long|exceeds?.{0,20}3000|prompt length/i.test(
      msg,
    )
  ) {
    return 'config_content';
  }
  if (/invalid.{0,40}prompt|prompt.{0,40}invalid|image.?size|pixel|unsupported.?config/i.test(msg)) {
    return 'config_content';
  }
  if (code.includes('CONFIG') || code === 'INPUT_REQUIRED') {
    return 'config_content';
  }

  if (
    /content.?policy|nsfw|safety.?system|moderat|blocked.?by.?policy/i.test(msg) ||
    code.includes('CONTENT')
  ) {
    return 'content_policy';
  }

  if (code.includes('TIMEOUT') || /timeout|timed?\s*out|deadline/i.test(msg)) {
    return 'timeout';
  }

  if (
    status === 403 ||
    /region|geo.?block|not available in|country|jurisdict|export.?control|restricted.?region/i.test(
      msg,
    )
  ) {
    return 'region_policy';
  }

  if (
    status === 429 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    /temporar|unavailable|overloaded|rate.?limit|try again later|capacity/i.test(msg)
  ) {
    return 'temporary_unavailable';
  }

  return 'unknown';
}

/** Map fine-grained kind → task FailureClass. */
export function failureKindToClass(
  kind: ProviderFailureKind | string,
): 'provider' | 'timeout' | 'config' | 'content' {
  switch (kind) {
    case 'timeout':
      return 'timeout';
    case 'config_content':
      return 'config';
    case 'content_policy':
      return 'content';
    case 'NEEDS_REQUOTE':
    case 'region_policy':
    default:
      return 'provider';
  }
}

const PROVIDER_TOKEN_RE =
  /openrouter|runware|siliconflow|deepseek|gemini|seedream|seedance|krea|bytedance|riverflow/i;

/** Consumer-safe error_code — never leak provider/model/catalog tokens. */
export function sanitizeErrorCodeForConsumer(errorCode: string): string {
  const raw = (errorCode || 'TASK_FAILED').trim();
  const upper = raw.toUpperCase();
  if (!PROVIDER_TOKEN_RE.test(raw) && !/\b[A-Z0-9_]+\.[A-Z0-9._-]+/i.test(raw)) {
    return upper.slice(0, 64) || 'TASK_FAILED';
  }
  if (/API_KEY|MISSING|CONFIG/i.test(upper)) return 'PROVIDER_CONFIG_MISSING';
  if (/TIMEOUT/i.test(upper)) return 'PROVIDER_TIMEOUT';
  if (/RATE|OVERLOAD|UNAVAILABLE|429|503/i.test(upper)) return 'PROVIDER_TEMPORARY';
  if (/CONTENT|NSFW|POLICY/i.test(upper)) return 'CONTENT_POLICY';
  return 'PROVIDER_EXECUTE_FAILED';
}

/** Consumer-safe error message — strip model/provider/catalog IDs. */
export function sanitizeProviderErrorForConsumer(message: string): string {
  const raw = message || '執行失敗';
  if (/positivePrompt|3000/i.test(raw)) {
    return '影像提示長度過長或不符供應商限制，請縮短需求或改換相容影像 Worker。';
  }
  if (/timeout|timed?\s*out/i.test(raw)) {
    return '影像步驟逾時。可重試同一人或改換其他相容影像 Worker（需新報價）。';
  }
  if (/api.?key|missing.?key|key.?required/i.test(raw)) {
    return '影像供應商暫時無法使用。可重試或改換相容影像 Worker（需新報價）。';
  }
  let out = raw;
  out = out.replace(
    /\b(?:openrouter|runware|siliconflow|deepseek|gemini|seedream|seedance|krea|bytedance|riverflow)[:/@][^\s,;]+/gi,
    '[model]',
  );
  out = out.replace(
    /\b(?:deepseek|gemini|seedream|seedance|gpt|claude|riverflow)[^\s,;]{0,40}/gi,
    '[model]',
  );
  out = out.replace(/\b(?:openrouter|runware|siliconflow)\b/gi, '[provider]');
  out = out.replace(
    /\b(?:writer|researcher|graphic_designer|animator|quality_inspector|document_assembler|image_extender|image_converter|image_editor)\.[a-z0-9._-]+/gi,
    '[worker]',
  );
  out = out.replace(/\bwkr_[a-f0-9]+\b/gi, '[worker]');
  return out.slice(0, 280);
}
