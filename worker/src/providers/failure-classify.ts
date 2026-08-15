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

/** Consumer-facing failure surface — never default text timeouts to image copy. */
export type ConsumerErrorModality =
  | 'text'
  | 'image'
  | 'video'
  | 'audio'
  | 'document'
  | 'unknown';

export interface SanitizeProviderErrorOptions {
  modality?: ConsumerErrorModality;
  /** Catalog worker id (preferred) or opaque ref — used to infer modality. */
  workerId?: string;
  capability?: string;
  /** output_modalities from catalog worker when available. */
  outputModalities?: string[];
}

const TEXT_WORKER_PREFIX_RE =
  /^(writer|researcher|quality_inspector|planner|document_ocr)\./i;
const IMAGE_WORKER_PREFIX_RE =
  /^(graphic_designer|image_extender|image_converter|image_editor)\./i;
const VIDEO_WORKER_PREFIX_RE =
  /^(animator|video_|speech\.video)/i;
const TEXT_WORKER_TOKEN_RE =
  /\b(?:writer|researcher|quality_inspector|planner|document_ocr)\.[a-z0-9._-]+/i;
const IMAGE_WORKER_TOKEN_RE =
  /\b(?:graphic_designer|image_extender|image_converter|image_editor)\.[a-z0-9._-]+/i;
const VIDEO_WORKER_TOKEN_RE =
  /\b(?:animator|video_[a-z0-9._-]+)\b/i;

/**
 * Infer consumer modality from explicit opts, capability, worker id, or message tokens.
 * Defaults to `unknown` — callers must not treat unknown as image.
 */
export function inferConsumerErrorModality(
  opts: SanitizeProviderErrorOptions & { message?: string } = {},
): ConsumerErrorModality {
  if (opts.modality && opts.modality !== 'unknown') return opts.modality;

  const cap = (opts.capability || '').toLowerCase();
  if (cap === 'text' || cap === 'vision') return 'text';
  if (cap === 'image_generate' || cap === 'image_edit' || cap.startsWith('image')) {
    return 'image';
  }
  if (cap.startsWith('video')) return 'video';
  if (cap === 'speech_stt' || cap === 'music' || cap.startsWith('audio')) return 'audio';
  if (cap === 'utility' || cap === 'document') return 'document';

  const outs = opts.outputModalities ?? [];
  if (outs.includes('image') && !outs.includes('video') && !outs.includes('text')) {
    return 'image';
  }
  if (outs.includes('video')) return 'video';
  if (outs.includes('text') && !outs.includes('image') && !outs.includes('video')) {
    return 'text';
  }

  const workerId = (opts.workerId || '').trim();
  if (TEXT_WORKER_PREFIX_RE.test(workerId)) return 'text';
  if (IMAGE_WORKER_PREFIX_RE.test(workerId)) return 'image';
  if (VIDEO_WORKER_PREFIX_RE.test(workerId)) return 'video';

  const msg = opts.message || '';
  if (TEXT_WORKER_TOKEN_RE.test(msg)) return 'text';
  if (IMAGE_WORKER_TOKEN_RE.test(msg)) return 'image';
  if (VIDEO_WORKER_TOKEN_RE.test(msg)) return 'video';
  // positivePrompt is image-pipeline specific.
  if (/positivePrompt|3000/i.test(msg)) return 'image';

  return 'unknown';
}

function consumerCopyForKind(
  modality: ConsumerErrorModality,
  kind: 'timeout' | 'api_key' | 'prompt_limit',
): string {
  if (kind === 'prompt_limit') {
    if (modality === 'image' || modality === 'unknown') {
      return '影像提示長度過長或不符供應商限制，請縮短需求或改換相容影像 Worker。';
    }
    return '步驟提示不符供應商限制，請縮短需求後重試。';
  }
  if (kind === 'timeout') {
    switch (modality) {
      case 'image':
        return '影像步驟逾時。可重試同一人或改換其他相容影像 Worker（需新報價）。';
      case 'video':
        return '影片步驟逾時。可重試同一人或改換其他相容 Worker（需新報價）。';
      case 'text':
        return '文字步驟逾時。可重試同一人或改換其他相容文字 Worker（需新報價）。';
      default:
        return '步驟逾時。可重試同一人或改換其他相容 Worker（需新報價）。';
    }
  }
  // api_key / provider config
  switch (modality) {
    case 'image':
      return '影像供應商暫時無法使用。可重試或改換相容影像 Worker（需新報價）。';
    case 'video':
      return '影片供應商暫時無法使用。可重試或改換相容 Worker（需新報價）。';
    case 'text':
      return '文字供應商暫時無法使用。可重試或改換相容文字 Worker（需新報價）。';
    default:
      return '供應商暫時無法使用。可重試或改換相容 Worker（需新報價）。';
  }
}

/** Consumer-safe error message — strip model/provider/catalog IDs. */
export function sanitizeProviderErrorForConsumer(
  message: string,
  opts: SanitizeProviderErrorOptions = {},
): string {
  const raw = message || '執行失敗';
  const modality = inferConsumerErrorModality({ ...opts, message: raw });

  if (/positivePrompt|3000/i.test(raw)) {
    return consumerCopyForKind(modality, 'prompt_limit');
  }
  if (/timeout|timed?\s*out|PROVIDER_TIMEOUT/i.test(raw)) {
    return consumerCopyForKind(modality, 'timeout');
  }
  if (/api.?key|missing.?key|key.?required|API_KEY_MISSING/i.test(raw)) {
    return consumerCopyForKind(modality, 'api_key');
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
