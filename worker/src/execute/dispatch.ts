import {
  NEEDS_REQUOTE_CODE,
  REGION_BLOCKED_NEEDS_REQUOTE_MESSAGE,
  WORKER_GEO_UNAVAILABLE_CODE,
} from '../geo';
import { getSkillRunner } from '../skills/index';
import {
  createLiveProviderRegistry,
  createMockProviderRegistry,
  getProviderRegistry,
  type ProviderRegistry,
} from '../providers/registry';
import {
  bytesToDataUrl,
  createRunwareClient,
  isSeedreamModelId,
  resolveSeedreamImageSize,
  toRunwareModelId,
} from '../providers/runware';
import { mockI2iTransformPng, mockMp4Bytes, mockPngBytes } from '../providers/mock-ai';
import { creditsForTokenUsage, creditsFromCatalogFlat } from './credits';
import { researchArtifactKey, writeTextArtifact } from './artifact';
import { CatalogResolveError, orderBindingsByPriority, resolveWorkerStep } from './resolve';
import {
  computeOutpaintExtents,
  isContentPolicyError,
  isProviderSizeRejectError,
  parseSizeSafe,
  targetSizeForBrief,
  pngAspectMismatch,
} from './image-fulfillment';
import { readPngDimensions } from '../skills/handlers/png-fit';
import type {
  ExecuteCatalogWorkerOptions,
  ExecuteLaneCOptions,
  ExecuteStepFailure,
  ExecuteStepInput,
  ExecuteStepResult,
  ExecuteStepSuccess,
  ExtraArtifact,
  ResolvedWorkerStep,
} from './types';
import {
  DOCUMENT_ASSEMBLE_TIMEOUT_MS,
  LLM_PROVIDER_TIMEOUT_MS,
  LLM_STEP_TIMEOUT_MS,
  LOCAL_TOOL_TIMEOUT_MS,
  MEDIA_STEP_TIMEOUT_MS,
  TimeoutError,
  withTimeout,
} from './timeouts';
import { clampWorkersAiMaxTokens } from '../providers/text/workers-ai';
import { runWorkersAiStill } from '../providers/image/workers-ai';
import { stillRejectReason } from '../providers/image/still-quality';
import { resolveWorkersAiInferenceMode } from '../providers/workers-ai-mode';
import { isDocImageSheetWorker, runDocImageSheetT2i } from './sheet-t2i';

function fail(
  workerId: string,
  errorCode: string,
  errorMessage: string,
  opts: {
    lane?: ExecuteStepFailure['lane'];
    captured?: number;
    details?: Record<string, unknown>;
  } = {},
): ExecuteStepFailure {
  return {
    ok: false,
    worker_id: workerId,
    lane: opts.lane,
    error_code: errorCode,
    error_message: errorMessage,
    captured_credits_so_far: opts.captured ?? 0,
    rerun_hint: 'edit_input',
    details: opts.details,
  };
}

function userTextFromInput(input: ExecuteStepInput): string {
  const text =
    (typeof input.text === 'string' && input.text) ||
    (typeof input.markdown === 'string' && input.markdown) ||
    '';
  return text.trim();
}

function abilityOptions(abilities: Record<string, unknown> | undefined): {
  max_output_tokens?: number;
  temperature_default?: number;
} {
  const options = abilities?.options;
  if (!options || typeof options !== 'object') return {};
  const o = options as Record<string, unknown>;
  return {
    max_output_tokens:
      typeof o.max_output_tokens === 'number' ? o.max_output_tokens : undefined,
    temperature_default:
      typeof o.temperature_default === 'number' ? o.temperature_default : undefined,
  };
}

function resolveRegistry(opts: ExecuteCatalogWorkerOptions): ProviderRegistry {
  if (opts.mockAiProviders) {
    return createMockProviderRegistry();
  }
  const hasAnyProvider =
    Boolean(opts.openRouterApiKey) ||
    Boolean(opts.runwareApiKey) ||
    Boolean(opts.workersAi);
  if (hasAnyProvider) {
    return createLiveProviderRegistry({
      ...(opts.openRouterApiKey ? { openRouterApiKey: opts.openRouterApiKey } : {}),
      ...(opts.runwareApiKey ? { runwareApiKey: opts.runwareApiKey } : {}),
      ...(opts.workersAi ? { workersAi: opts.workersAi } : {}),
      workersAiInferenceMode: opts.workersAiInferenceMode ?? 'off',
      allowMockTextFallback: false,
    });
  }
  return getProviderRegistry();
}

async function runLaneA(
  opts: ExecuteCatalogWorkerOptions,
  captured: number,
): Promise<ExecuteStepResult> {
  const resolved = resolveWorkerStep(opts.catalog, opts.workerId);
  const skillId = resolved.skill_id!;
  const runner = getSkillRunner();
  const config = {
    ...(resolved.config_defaults ?? {}),
    ...(typeof opts.input.config === 'object' && opts.input.config
      ? (opts.input.config as Record<string, unknown>)
      : {}),
  };

  const flat = creditsFromCatalogFlat(
    opts.catalog.rate_cards,
    resolved.rate_card_ids,
    0,
  );

  const outcome = await runner.run({
    skill_id: skillId,
    input: opts.input as Record<string, unknown>,
    config,
    config_schema: resolved.config_schema,
    flat_credits: flat || undefined,
    // Wire Worker env.ASSETS so document.assemble can embed CJK FontFile2.
    host: opts.assets ? { assets: opts.assets } : undefined,
  });

  if (!outcome.ok) {
    return fail(
      opts.workerId,
      (outcome.code || 'SKILL_FAILED').toUpperCase(),
      outcome.message || outcome.code || 'Skill failed',
      {
        lane: 'A',
        captured,
        details: outcome.details,
      },
    );
  }

  const text = outcome.artifact.text ?? '';
  const bytes =
    outcome.artifact.bytes instanceof Uint8Array && outcome.artifact.bytes.byteLength > 0
      ? outcome.artifact.bytes
      : null;
  const mime = outcome.artifact.mime ?? (bytes ? 'application/octet-stream' : 'text/plain; charset=utf-8');
  const storedDocument =
    Boolean(bytes) &&
    (mime.includes('pdf') ||
      mime.includes('wordprocessingml') ||
      mime.includes('officedocument'));

  // P0-A: stub / degraded skill outcomes must never become step success or Capture.
  // Exception: assemble already produced a real PDF/DOCX — do not flip the
  // parent task to failed (null/RUNTIME_UNAVAILABLE) over warnings or a
  // non-ready runtime_status. Real assemble failures stay ok:false above.
  if (outcome.runtime_status !== 'ready' && !storedDocument) {
    return fail(opts.workerId, 'RUNTIME_UNAVAILABLE', `Skill runtime not ready: ${outcome.runtime_status}`, {
      lane: 'A',
      captured,
      details: {
        runtime_status: outcome.runtime_status,
        skill_id: skillId,
        warnings: outcome.warnings,
        ...(outcome.artifact.meta ? { artifact_meta: outcome.artifact.meta } : {}),
      },
    });
  }
  const artifactKey =
    outcome.artifact.artifact_key ??
    researchArtifactKey(
      opts.workerId,
      opts.artifactPrefix ?? 'artifacts/skills',
      mime,
    );

  if (bytes) {
    if (opts.assets) {
      await opts.assets.put(artifactKey, bytes, {
        httpMetadata: { contentType: mime },
      });
    }
  } else {
    await writeTextArtifact(opts.assets, artifactKey, text || '(empty)', mime);
  }

  const credits = outcome.usage.credits;
  await opts.credits?.onCaptureStep?.(credits, {
    worker_id: opts.workerId,
    step_index: 0,
  });

  const success: ExecuteStepSuccess = {
    ok: true,
    worker_id: opts.workerId,
    lane: 'A',
    artifact_key: artifactKey,
    artifact_text: text || undefined,
    mime,
    usage: {
      credits,
      skill_id: skillId,
      unit: outcome.usage.unit,
      unit_count: outcome.usage.unit_count,
      model_route: resolved.model_route,
    },
  };
  return success;
}

/**
 * Cross-provider fallback bindings for the same logical model.
 * After primary attempts, try remaining catalog-authorised providers
 * (openrouter / runware / workers-ai / siliconflow) — never cross logical model.
 */
function crossProviderFallbackBindings(
  resolved: ReturnType<typeof resolveWorkerStep>,
  alreadyTried: Set<string>,
) {
  const fallbackProviders = new Set([
    'openrouter',
    'runware',
    'siliconflow',
    'workers-ai',
  ]);

  return orderBindingsByPriority(resolved.bindings).filter(
    (b) =>
      fallbackProviders.has(b.provider) &&
      !alreadyTried.has(`${b.provider}:${b.provider_model_id}`) &&
      isSameLogicalModel(resolved, b),
  );
}

/**
 * Check whether a binding targets the same logical model as the worker's route.
 * Uses worker.logical_model_id or route-level logical_model_id as the SSOT.
 */
function isSameLogicalModel(
  resolved: ReturnType<typeof resolveWorkerStep>,
  binding: { provider: string; provider_model_id: string },
): boolean {
  const logicalModelId = resolved.logical_model_id ?? resolved.route.logical_model_id;
  if (!logicalModelId) {
    return resolved.bindings.some((b) => b.provider_model_id === binding.provider_model_id);
  }
  return true;
}

/** @deprecated Removed — ADR-0008 / ADR-0015 forbid cross-logical-model region fallback. */
export const LANE_B_REGION_FALLBACK_MODELS: readonly string[] = [];

export function isOpenRouterRegionBlockedError(message: string): boolean {
  return /(?:\b403\b|not available in your region|unavailable in (?:your|this) region)/i.test(
    message,
  );
}

async function runLaneB(
  opts: ExecuteCatalogWorkerOptions,
  captured: number,
): Promise<ExecuteStepResult> {
  const resolved = resolveWorkerStep(opts.catalog, opts.workerId);
  // All catalog bindings by priority — no OpenRouter privilege.
  // workers-ai skipped when inference mode is off (filtered below at execute).
  const candidates = orderBindingsByPriority(resolved.bindings);
  if (candidates.length === 0) {
    return fail(
      opts.workerId,
      'BINDING_MISSING',
      `No provider binding for Lane B worker ${opts.workerId}`,
      { lane: 'B', captured },
    );
  }

  const text = userTextFromInput(opts.input);
  if (!text) {
    return fail(opts.workerId, 'INPUT_REQUIRED', 'Research input text is required.', {
      lane: 'B',
      captured,
    });
  }

  const optsAbilities = abilityOptions(resolved.abilities);
  const registry = resolveRegistry(opts);

  let result;
  const errors: string[] = [];
  const attempted = new Set<string>();
  const tryExecute = async (provider: string, providerModelId: string) => {
    attempted.add(`${provider}:${providerModelId}`);
    return registry.executeText({
      provider,
      provider_model_id: providerModelId,
      model_route: resolved.model_route,
      system_prompt: resolved.base_prompt,
      user_text: text,
      max_output_tokens:
        provider.toLowerCase() === 'workers-ai'
          ? clampWorkersAiMaxTokens(optsAbilities.max_output_tokens)
          : (optsAbilities.max_output_tokens ?? 2048),
      temperature: optsAbilities.temperature_default ?? 0.4,
    });
  };

  for (const binding of candidates) {
    try {
      result = await withTimeout(
        tryExecute(binding.provider, binding.provider_model_id),
        LLM_PROVIDER_TIMEOUT_MS,
        'PROVIDER_TIMEOUT',
        `${binding.provider} call exceeded ${LLM_PROVIDER_TIMEOUT_MS / 1000}s.`,
      );
      break;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      errors.push(`${binding.provider}:${binding.provider_model_id}: ${message}`);
      // Auth on workers-ai is fail-closed for that binding; still try next same-logical.
      // Never inject cross-logical-model fallbacks.
      continue;
    }
  }

  // If primary list exhausted with no success, try any remaining same-logical bindings
  // that were not already attempted (defensive — orderBindings already listed all).
  if (!result) {
    const extras = crossProviderFallbackBindings(resolved, attempted);
    for (const binding of extras) {
      try {
        result = await withTimeout(
          tryExecute(binding.provider, binding.provider_model_id),
          LLM_PROVIDER_TIMEOUT_MS,
          'PROVIDER_TIMEOUT',
          `${binding.provider} call exceeded ${LLM_PROVIDER_TIMEOUT_MS / 1000}s.`,
        );
        break;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        errors.push(`${binding.provider}:${binding.provider_model_id}: ${message}`);
        continue;
      }
    }
  }

  // ADR-0008 / asia_default_capability_closed: NEVER inject cross-logical-model
  // fallbacks (former LANE_B_REGION_FALLBACK_MODELS DeepSeek/Kimi). Fail closed → requote.
  if (!result) {
    const regionBlocked = errors.some((entry) => isOpenRouterRegionBlockedError(entry));
    if (regionBlocked) {
      return fail(opts.workerId, WORKER_GEO_UNAVAILABLE_CODE, REGION_BLOCKED_NEEDS_REQUOTE_MESSAGE, {
        lane: 'B',
        captured,
        details: {
          attempted: [...attempted],
          failure_kind: NEEDS_REQUOTE_CODE,
          policy: 'asia_default_capability_closed',
        },
      });
    }
    return fail(opts.workerId, 'PROVIDER_EXECUTE_FAILED', errors.join(' | ') || 'all bindings failed', {
      lane: 'B',
      captured,
      details: { attempted: [...attempted] },
    });
  }

  const credits = creditsForTokenUsage(
    opts.catalog.rate_cards,
    resolved.rate_card_ids,
    result.usage.input_tokens ?? 0,
    result.usage.output_tokens ?? 0,
  );

  const artifactKey = researchArtifactKey(
    opts.workerId,
    opts.artifactPrefix ?? 'artifacts',
  );
  await writeTextArtifact(opts.assets, artifactKey, result.text);

  await opts.credits?.onCaptureStep?.(credits, {
    worker_id: opts.workerId,
    step_index: 0,
  });

  return {
    ok: true,
    worker_id: opts.workerId,
    lane: 'B',
    artifact_key: artifactKey,
    artifact_text: result.text,
    mime: 'text/markdown; charset=utf-8',
    usage: {
      credits,
      input_tokens: result.usage.input_tokens,
      output_tokens: result.usage.output_tokens,
      provider: result.usage.provider,
      model_route: resolved.model_route,
      provider_usage: result.usage,
    },
  };
}

async function withStepTimeout(
  work: Promise<ExecuteStepResult>,
  ms: number,
  code: string,
  message: string,
  workerId: string,
  captured: number,
  lane?: ExecuteStepFailure['lane'],
): Promise<ExecuteStepResult> {
  try {
    return await withTimeout(work, ms, code, message);
  } catch (error) {
    if (error instanceof TimeoutError) {
      return fail(workerId, error.code, error.message, { captured, lane });
    }
    throw error;
  }
}

/**
 * Execute one Catalog Worker via Lane A｜B (C via executeLaneC).
 * Thin Runware I2V / T2I shortcuts for media workers (even if catalog marks Lane C).
 * Server-side only. Credits hooks optional — usage.credits always computed when possible.
 *
 * Timeouts: local tool 30s; text LLM 90s; thin media aligned with Runware poll (~10 min).
 */
export async function executeCatalogWorker(
  opts: ExecuteCatalogWorkerOptions,
): Promise<ExecuteStepResult> {
  const captured = opts.capturedCreditsSoFar ?? 0;

  let resolved;
  try {
    resolved = resolveWorkerStep(opts.catalog, opts.workerId);
  } catch (error) {
    if (error instanceof CatalogResolveError) {
      return fail(opts.workerId, error.code, error.message, { captured });
    }
    throw error;
  }

  if (canThinI2v(resolved)) {
    return withStepTimeout(
      runThinI2v(opts, resolved, captured),
      MEDIA_STEP_TIMEOUT_MS,
      'STEP_TIMEOUT',
      `LLM/media step exceeded ${MEDIA_STEP_TIMEOUT_MS / 1000}s.`,
      opts.workerId,
      captured,
      'C',
    );
  }

  if (canThinOutpaint(resolved)) {
    return withStepTimeout(
      runThinOutpaint(opts, resolved, captured),
      MEDIA_STEP_TIMEOUT_MS,
      'STEP_TIMEOUT',
      `LLM/media step exceeded ${MEDIA_STEP_TIMEOUT_MS / 1000}s.`,
      opts.workerId,
      captured,
      'C',
    );
  }

  if (canThinI2i(resolved)) {
    return withStepTimeout(
      runThinI2i(opts, resolved, captured),
      MEDIA_STEP_TIMEOUT_MS,
      'STEP_TIMEOUT',
      `LLM/media step exceeded ${MEDIA_STEP_TIMEOUT_MS / 1000}s.`,
      opts.workerId,
      captured,
      'C',
    );
  }

  if (canThinT2i(resolved)) {
    return withStepTimeout(
      runThinT2i(opts, resolved, captured),
      MEDIA_STEP_TIMEOUT_MS,
      'STEP_TIMEOUT',
      `LLM/media step exceeded ${MEDIA_STEP_TIMEOUT_MS / 1000}s.`,
      opts.workerId,
      captured,
      'C',
    );
  }

  if (resolved.lane === 'C') {
    return fail(
      opts.workerId,
      'LANE_C_USE_EXECUTE_LANE_C',
      'Hybrid workers must use executeLaneC with explicit steps (no Crew DoD this phase).',
      { lane: 'C', captured },
    );
  }

  if (resolved.lane === 'A') {
    const assemble = resolved.skill_id === 'skill.document.assemble';
    const budget = assemble ? DOCUMENT_ASSEMBLE_TIMEOUT_MS : LOCAL_TOOL_TIMEOUT_MS;
    return withStepTimeout(
      runLaneA(opts, captured),
      budget,
      'TOOL_TIMEOUT',
      `Local tool step exceeded ${budget / 1000}s.`,
      opts.workerId,
      captured,
      'A',
    );
  }

  return withStepTimeout(
    runLaneB(opts, captured),
    LLM_STEP_TIMEOUT_MS,
    'STEP_TIMEOUT',
    `LLM step exceeded ${LLM_STEP_TIMEOUT_MS / 1000}s.`,
    opts.workerId,
    captured,
    'B',
  );
}

function canThinI2v(resolved: ResolvedWorkerStep): boolean {
  const outs =
    resolved.worker.output_modalities ??
    (resolved.abilities?.output_modalities as string[] | undefined) ??
    [];
  if (!outs.includes('video')) return false;
  const runware = resolved.bindings.find((b) => b.provider === 'runware');
  return Boolean(runware?.provider_model_id);
}

function canThinOutpaint(resolved: ResolvedWorkerStep): boolean {
  const family = resolved.worker.role_family;
  const opts = resolved.abilities?.options as Record<string, unknown> | undefined;
  const isExtender =
    family === 'image_extender' ||
    resolved.worker.id.startsWith('image_extender.') ||
    opts?.task_type === 'outpaint';
  if (!isExtender) return false;
  const runware = resolved.bindings.find((b) => b.provider === 'runware');
  return Boolean(runware?.provider_model_id);
}

function isImageEditorWorker(resolved: ResolvedWorkerStep): boolean {
  if (resolved.worker.id.startsWith('image_editor.')) return true;
  const tags = resolved.worker.search_tags ?? [];
  // Do not treat bare "i2i" as editor — T2I designers also advertise i2i.
  return tags.some((t) =>
    /^(image-edit|planning:use-for-image-edits)$/i.test(t.trim()),
  );
}

/**
 * Image→image (style / instruction edit). Takes precedence over thin T2I for editors.
 */
function canThinI2i(resolved: ResolvedWorkerStep): boolean {
  if (canThinOutpaint(resolved)) return false;
  if (!isImageEditorWorker(resolved)) return false;
  const outs =
    resolved.worker.output_modalities ??
    (resolved.abilities?.output_modalities as string[] | undefined) ??
    [];
  if (!outs.includes('image') || outs.includes('video')) return false;
  const runware = resolved.bindings.find((b) => b.provider === 'runware');
  return Boolean(runware?.provider_model_id);
}

function canThinT2i(resolved: ResolvedWorkerStep): boolean {
  if (canThinOutpaint(resolved)) return false;
  if (canThinI2i(resolved)) return false;
  const outs =
    resolved.worker.output_modalities ??
    (resolved.abilities?.output_modalities as string[] | undefined) ??
    [];
  if (!outs.includes('image') || outs.includes('video')) return false;
  const runware = resolved.bindings.find((b) => b.provider === 'runware');
  const workersAi = resolved.bindings.find((b) => b.provider === 'workers-ai');
  return Boolean(runware?.provider_model_id || workersAi?.provider_model_id);
}

function clampT2iCount(n: number): number {
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(5, Math.max(1, Math.round(n)));
}

/**
 * Parse designer STEP / scale into N images.
 * Explicit 数量 N wins (quality sample can pass 5). Scale buckets → loop default 2.
 * Standalone wallpaper / no count → 1.
 */
export function parseT2iImageCount(prompt: string, isIllustratedDoc = false): number {
  // Quality-sample explicit override: 品質樣本 / quality sample → 5
  if (/品質[樣样]本|quality[\s-]?sample/i.test(prompt)) {
    return 5;
  }

  // Explicit count patterns: 數量 N, 数量 N, count: N, count N
  const explicitMatch = /(?:數量|数量|count)[:\s]*(\d+)/i.exec(prompt);
  if (explicitMatch) {
    const n = parseInt(explicitMatch[1]!, 10);
    // For illustrated documents, clamp to ILLUSTRATED_PDF_LOOP_N (2) even if STEP says higher.
    // This prevents old "数量 5" from scale parser leak from triggering 5-image generation.
    if (isIllustratedDoc && n > ILLUSTRATED_PDF_LOOP_N) {
      return ILLUSTRATED_PDF_LOOP_N;
    }
    return Math.min(5, Math.max(1, n));
  }

  // Default: ILLUSTRATED_PDF_LOOP_N (2) for illustrated documents, 1 for standalone T2I
  return isIllustratedDoc ? ILLUSTRATED_PDF_LOOP_N : 1;
}

/**
 * Generate N distinct per-image prompts from a single designer prompt.
 * Slices by chapter markers, numbered items, or generic "view N" subdivisions.
 * Each returned prompt should generate ONE image only.
 */
export function t2iChapterSlices(prompt: string, n: number): string[] {
  if (n <= 1) return [prompt];

  // Try to find numbered items/chapters: 1. xxx 2. xxx or 圖一 圖二
  const numberedPattern = /(?:^|\n)\s*(?:\d+[.\)、]|圖[一二三四五六七八九十]|图[一二三四五六七八九十]|[一二三四五六]、)/;
  const hasNumbered = numberedPattern.test(prompt);

  if (hasNumbered) {
    // Split by numbered items
    const parts = prompt.split(/(?=(?:^|\n)\s*(?:\d+[.\)、]|圖[一二三四五六七八九十]|图[一二三四五六七八九十]|[一二三四五六]、))/);
    const cleaned = parts.map(p => p.trim()).filter(p => p.length > 10);
    if (cleaned.length >= n) {
      return cleaned.slice(0, n);
    }
  }

  // Try to find section markers: ### or --- or 第N章/節
  const sectionPattern = /(?:^|\n)(?:#{2,3}\s+|---+\s*\n|第[一二三四五六七八九十\d]+[章節节])/;
  const hasSections = sectionPattern.test(prompt);

  if (hasSections) {
    const parts = prompt.split(/(?=(?:^|\n)(?:#{2,3}\s+|---+\s*\n|第[一二三四五六七八九十\d]+[章節节]))/);
    const cleaned = parts.map(p => p.trim()).filter(p => p.length > 10);
    if (cleaned.length >= n) {
      return cleaned.slice(0, n);
    }
  }

  // Generic subdivision: create N views from the base prompt
  const basePrompt = prompt.replace(/(?:數量|数量|count)[:\s]*\d+/gi, '').trim();
  const viewLabels = ['overview', 'detail view', 'alternate angle', 'close-up', 'wide shot'];
  const viewLabelsCn = ['總覽', '細節', '另一角度', '特寫', '全景'];

  // Detect if prompt is Chinese
  const isChinese = /[\u4e00-\u9fff]/.test(prompt);
  const labels = isChinese ? viewLabelsCn : viewLabels;

  return Array.from({ length: n }, (_, i) => {
    const label = labels[i % labels.length];
    // Add a unique view modifier to each prompt
    return `${basePrompt}\n\n[Image ${i + 1} of ${n}: ${label}]`;
  });
}

/** Default loop count for illustrated documents (sheet worker returns these as crops). */
export const ILLUSTRATED_PDF_LOOP_N = 4;

/**
 * Check if a prompt is for an illustrated document (PDF/DOCX with images).
 * Used to determine default N for parseT2iImageCount.
 * Detects: pdf, document, 插圖, 插畫, illustrated, designer STEP, visual style terms.
 */
function isIllustratedDocPrompt(prompt: string): boolean {
  return /(?:pdf|docx|document|報告|报告|圖文|图文|插圖|插图|插畫|插画|illustrated|designer|設計|设计|visual\s*style|視覺|视觉|cinematic|電影感|电影感|清晰寫實|清晰写实)/i.test(prompt) ||
    /(?:數量|数量|count)[:\s]*\d+/i.test(prompt) ||
    /\d+\s*[–\-~]\s*\d+\s*(?:張|张|images?|圖|图)/i.test(prompt);
}

/**
 * Thin Runware T2I for graphic_designer-style workers (text → still image).
 * Preventive Seedream size clamp only — no silent paid/local recovery chain (HITL).
 * Wrong aspect after success → FULFILLMENT_UNMET so chat can ask before appending a fix step.
 * N-loop: For illustrated PDFs, generates N separate images (default 2, max 5).
 * Each call asks for ONE image — never "2 images on one canvas".
 */
async function runThinT2i(
  opts: ExecuteCatalogWorkerOptions,
  resolved: ResolvedWorkerStep,
  captured: number,
): Promise<ExecuteStepResult> {
  if (isDocImageSheetWorker(resolved)) {
    return runDocImageSheetT2i(opts, resolved, captured);
  }

  const userText = userTextFromInput(opts.input);
  const basePromptText = resolved.base_prompt || '';
  const rawPrompt = userText || basePromptText;
  // Hard guard: truncate to soft/hard limits — never send prior Markdown dumps.
  const { composeT2iPositivePrompt } = await import('../planner/step-context');
  const basePrompt = composeT2iPositivePrompt(rawPrompt);
  if (!basePrompt.trim()) {
    return fail(opts.workerId, 'INPUT_REQUIRED', 'T2I requires a text prompt.', {
      lane: 'B',
      captured,
    });
  }

  // Parse N from BOTH user text AND resolved.base_prompt (designer STEP).
  // Check both sources so a stripped chat message cannot force N=1.
  const combinedHints = [userText, basePromptText].filter(Boolean).join('\n');
  const isIllustrated = isIllustratedDocPrompt(combinedHints);
  const imageCount = parseT2iImageCount(combinedHints, isIllustrated);
  const prompts = t2iChapterSlices(basePrompt, imageCount);

  if (opts.mockAiProviders) {
    const primaryKey = `${(opts.artifactPrefix ?? 'artifacts').replace(/\/$/, '')}/t2i/${opts.workerId.replace(/[^a-zA-Z0-9._-]+/g, '_')}/${Date.now()}_1.png`;
    const bytes = mockPngBytes();
    if (opts.assets) {
      await opts.assets.put(primaryKey, bytes, {
        httpMetadata: { contentType: 'image/png' },
      });
    }

    // Generate extra artifacts for N > 1
    const extraArtifacts: ExtraArtifact[] = [];
    for (let i = 2; i <= imageCount; i++) {
      const key = `${(opts.artifactPrefix ?? 'artifacts').replace(/\/$/, '')}/t2i/${opts.workerId.replace(/[^a-zA-Z0-9._-]+/g, '_')}/${Date.now()}_${i}.png`;
      if (opts.assets) {
        await opts.assets.put(key, mockPngBytes(), {
          httpMetadata: { contentType: 'image/png' },
        });
      }
      extraArtifacts.push({
        artifact_key: key,
        mime: 'image/png',
        label: `圖 ${i}`,
      });
    }

    const credits = creditsFromCatalogFlat(opts.catalog.rate_cards, resolved.rate_card_ids, imageCount);
    await opts.credits?.onCaptureStep?.(credits, { worker_id: opts.workerId, step_index: 0 });
    return {
      ok: true,
      worker_id: opts.workerId,
      lane: 'B',
      artifact_key: primaryKey,
      mime: 'image/png',
      usage: {
        credits,
        provider: 'mock',
        model_route: resolved.model_route,
        unit: 'image',
        unit_count: imageCount,
        provider_usage: {
          provider: 'mock',
          model_route: resolved.model_route,
          image_count: imageCount,
        },
      },
      ...(extraArtifacts.length > 0 ? { extra_artifacts: extraArtifacts } : {}),
    };
  }

  const cfBinding = resolved.bindings.find((b) => (b.provider || '').toLowerCase() === 'workers-ai');
  const runwareBinding = resolved.bindings.find((b) => (b.provider || '').toLowerCase() === 'runware');
  const inferenceMode = resolveWorkersAiInferenceMode(opts.workersAiInferenceMode);
  const cfOnly = Boolean(cfBinding?.provider_model_id) && !runwareBinding?.provider_model_id;
  const mayCallCf =
    Boolean(cfBinding?.provider_model_id) &&
    (inferenceMode !== 'off' || cfOnly);

  if (mayCallCf) {
    if (!opts.workersAi) {
      if (cfOnly) {
        return fail(
          opts.workerId,
          'WORKERS_AI_BINDING_MISSING',
          'Workers AI binding (env.AI) is required for this still worker.',
          { lane: 'B', captured },
        );
      }
    } else {
      try {
        const cfResults: Array<{ bytes: Uint8Array; key: string; width: number; height: number }> =
          [];
        for (let i = 0; i < prompts.length; i++) {
          const still = await runWorkersAiStill({
            ai: opts.workersAi,
            prompt: prompts[i]!,
          });
          const artifactKey = `${(opts.artifactPrefix ?? 'artifacts').replace(/\/$/, '')}/t2i/${opts.workerId.replace(/[^a-zA-Z0-9._-]+/g, '_')}/${Date.now()}_${i + 1}.png`;
          if (opts.assets) {
            await opts.assets.put(artifactKey, still.png, {
              httpMetadata: { contentType: 'image/png' },
            });
          }
          cfResults.push({
            bytes: still.png,
            key: artifactKey,
            width: still.width,
            height: still.height,
          });
        }
        const primary = cfResults[0]!;
        const mismatch = pngAspectMismatch(primary.bytes, basePrompt);
        if (mismatch.mismatch && mismatch.hint) {
          return fail(
            opts.workerId,
            'FULFILLMENT_UNMET',
            `Image aspect does not match the brief (got ${mismatch.width}×${mismatch.height}, expected ${mismatch.hint}).`,
            {
              lane: 'B',
              captured,
              details: {
                recovery_reason: 'wrong_aspect',
                target_aspect: mismatch.hint,
                width: mismatch.width,
                height: mismatch.height,
                artifact_key: primary.key,
                suggested_worker: 'image_converter.utility.local',
              },
            },
          );
        }
        const extraArtifacts: ExtraArtifact[] = cfResults.slice(1).map((r, idx) => ({
          artifact_key: r.key,
          mime: 'image/png',
          label: `圖 ${idx + 2}`,
        }));
        const credits = creditsFromCatalogFlat(
          opts.catalog.rate_cards,
          resolved.rate_card_ids,
          cfResults.length,
        );
        await opts.credits?.onCaptureStep?.(credits, {
          worker_id: opts.workerId,
          step_index: 0,
        });
        return {
          ok: true,
          worker_id: opts.workerId,
          lane: 'B',
          artifact_key: primary.key,
          mime: 'image/png',
          usage: {
            credits,
            provider: 'workers-ai',
            model_route: resolved.model_route,
            unit: 'image',
            unit_count: cfResults.length,
            provider_usage: {
              provider: 'workers-ai',
              model_route: resolved.model_route,
              image_count: cfResults.length,
              width: primary.width,
              height: primary.height,
            },
          },
          ...(extraArtifacts.length > 0 ? { extra_artifacts: extraArtifacts } : {}),
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (cfOnly) {
          const { classifyProviderFailure: classify } = await import('../providers/failure-classify');
          return fail(opts.workerId, 'PROVIDER_EXECUTE_FAILED', message, {
            lane: 'B',
            captured,
            details: {
              failure_kind: classify(message, { errorCode: 'PROVIDER_EXECUTE_FAILED' }),
              still_reject: /UNUSABLE|empty|tiny/i.test(message)
                ? message
                : stillRejectReason(new Uint8Array()),
              provider: 'workers-ai',
            },
          });
        }
        // Dual-bind same worker only — Seedream fallback is a different SKU (picker).
      }
    }
  }

  const apiKey = opts.runwareApiKey?.trim();
  if (!apiKey) {
    return fail(
      opts.workerId,
      runwareBinding ? 'RUNWARE_API_KEY_MISSING' : 'WORKERS_AI_BINDING_MISSING',
      runwareBinding
        ? 'Runware API key required for T2I.'
        : 'Workers AI binding (env.AI) is required for this still worker.',
      {
      lane: 'B',
      captured,
    });
  }

  if (!runwareBinding) {
    return fail(
      opts.workerId,
      'PROVIDER_BINDING_MISSING',
      'No Runware or Workers AI image binding for this still worker.',
      { lane: 'B', captured },
    );
  }

  const binding = runwareBinding;
  const model = toRunwareModelId(binding.provider_model_id);
  const defaults = resolved.config_defaults ?? {};
  const defaultSize =
    (typeof defaults.image_size === 'string' && defaults.image_size) || '2048x2048';
  // Preventive clamp only (not a recovery loop). Legacy 1024x1024 → Seedream band.
  const imageSize = isSeedreamModelId(model)
    ? resolveSeedreamImageSize({ prompt: basePrompt, defaultSize })
    : defaultSize;

  const rw = createRunwareClient({
    apiKey,
    fetchImpl: opts.fetchImpl,
  });

  // N-loop: generate each image separately (never ask for multiple on one canvas)
  const results: Array<{ bytes: Uint8Array; cost: number; key: string }> = [];
  let totalCost = 0;

  for (let i = 0; i < prompts.length; i++) {
    const prompt = prompts[i]!;
    const taskUUID = crypto.randomUUID();

    let image;
    try {
      image = await rw.submitAndPollT2I({
        model,
        prompt,
        taskUUID,
        imageSize,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const sizeReject = isProviderSizeRejectError(message);
      const { classifyProviderFailure: classify } = await import('../providers/failure-classify');
      const failure_kind = classify(message, { errorCode: 'PROVIDER_EXECUTE_FAILED' });
      return fail(opts.workerId, 'PROVIDER_EXECUTE_FAILED', message, {
        lane: 'B',
        captured,
        details: {
          failure_kind,
          image_index: i + 1,
          total_requested: prompts.length,
          completed: results.length,
          ...(sizeReject ? { recovery_reason: 'size_reject', attempted_size: imageSize } : {}),
          ...(isContentPolicyError(message) ? { reason: 'content_policy' } : {}),
        },
      });
    }

    const artifactKey = `${(opts.artifactPrefix ?? 'artifacts').replace(/\/$/, '')}/t2i/${opts.workerId.replace(/[^a-zA-Z0-9._-]+/g, '_')}/${Date.now()}_${i + 1}.png`;
    if (opts.assets) {
      await opts.assets.put(artifactKey, image.bytes, {
        httpMetadata: { contentType: 'image/png' },
      });
    }

    results.push({ bytes: image.bytes, cost: image.cost, key: artifactKey });
    totalCost += image.cost;
  }

  // Primary artifact is the first image
  const primaryResult = results[0]!;

  // Check aspect of primary image only (simplification)
  const mismatch = pngAspectMismatch(primaryResult.bytes, basePrompt);
  if (mismatch.mismatch && mismatch.hint) {
    return fail(
      opts.workerId,
      'FULFILLMENT_UNMET',
      `Image aspect does not match the brief (got ${mismatch.width}×${mismatch.height}, expected ${mismatch.hint}).`,
      {
        lane: 'B',
        captured,
        details: {
          recovery_reason: 'wrong_aspect',
          target_aspect: mismatch.hint,
          width: mismatch.width,
          height: mismatch.height,
          artifact_key: primaryResult.key,
          suggested_worker: 'image_converter.utility.local',
        },
      },
    );
  }

  // Build extra_artifacts for images 2..N
  const extraArtifacts: ExtraArtifact[] = results.slice(1).map((r, idx) => ({
    artifact_key: r.key,
    mime: 'image/png',
    label: `圖 ${idx + 2}`,
  }));

  const credits = creditsFromCatalogFlat(
    opts.catalog.rate_cards,
    resolved.rate_card_ids,
    results.length,
  );

  await opts.credits?.onCaptureStep?.(credits, {
    worker_id: opts.workerId,
    step_index: 0,
  });

  return {
    ok: true,
    worker_id: opts.workerId,
    lane: 'B',
    artifact_key: primaryResult.key,
    mime: 'image/png',
    usage: {
      credits,
      provider: 'runware',
      model_route: resolved.model_route,
      unit: 'image',
      unit_count: results.length,
      provider_usage: {
        provider: 'runware',
        model_route: resolved.model_route,
        provider_cost_usd: totalCost,
        image_count: results.length,
      },
    },
    ...(extraArtifacts.length > 0 ? { extra_artifacts: extraArtifacts } : {}),
  };
}

/**
 * Thin I2I for image_editor workers (seed image + style/instruction → edited image).
 * Live path uses Runware imageInference + referenceImages (same contract as generateEndScene).
 * Missing image fails closed (INPUT_REQUIRED) — never silently degrade to T2I.
 */

/**
 * Thin I2I for image_editor workers (seed image + style/instruction → edited image).
 * Live path uses Runware imageInference + referenceImages (same contract as generateEndScene).
 * Missing image fails closed (INPUT_REQUIRED) — never silently degrade to T2I.
 */
async function runThinI2i(
  opts: ExecuteCatalogWorkerOptions,
  resolved: ResolvedWorkerStep,
  captured: number,
): Promise<ExecuteStepResult> {
  const imageBytes = opts.input.image_bytes as Uint8Array | undefined;
  const imageMime =
    (typeof opts.input.image_mime === 'string' && opts.input.image_mime) || 'image/jpeg';
  if (!imageBytes || imageBytes.byteLength === 0) {
    return fail(
      opts.workerId,
      'INPUT_REQUIRED',
      'Image edit requires an uploaded image (image_bytes).',
      { lane: 'B', captured },
    );
  }

  // Basic MIME gate — reject non-image payloads early.
  if (!/^image\/(png|jpeg|jpg|webp)$/i.test(imageMime)) {
    return fail(
      opts.workerId,
      'INPUT_INVALID',
      'Image edit accepts PNG, JPEG, or WebP only.',
      { lane: 'B', captured, details: { image_mime: imageMime } },
    );
  }

  const prompt =
    userTextFromInput(opts.input) ||
    resolved.base_prompt ||
    'Edit the image according to the instruction.';

  if (opts.mockAiProviders) {
    // Deterministic transform of the source — never the solid-blue mockPngBytes placeholder.
    const bytes = await mockI2iTransformPng(imageBytes);
    const artifactKey = `${(opts.artifactPrefix ?? 'artifacts').replace(/\/$/, '')}/i2i/${opts.workerId.replace(/[^a-zA-Z0-9._-]+/g, '_')}/${Date.now()}.png`;
    if (opts.assets) {
      await opts.assets.put(artifactKey, bytes, {
        httpMetadata: { contentType: 'image/png' },
      });
    }
    const credits = creditsFromCatalogFlat(opts.catalog.rate_cards, resolved.rate_card_ids, 1);
    await opts.credits?.onCaptureStep?.(credits, { worker_id: opts.workerId, step_index: 0 });
    return {
      ok: true,
      worker_id: opts.workerId,
      lane: 'B',
      artifact_key: artifactKey,
      mime: 'image/png',
      usage: {
        credits,
        provider: 'mock',
        model_route: resolved.model_route,
        unit: 'image',
        unit_count: 1,
        provider_usage: {
          provider: 'mock',
          model_route: resolved.model_route,
          image_count: 1,
        },
      },
    };
  }

  const apiKey = opts.runwareApiKey?.trim();
  if (!apiKey) {
    return fail(opts.workerId, 'RUNWARE_API_KEY_MISSING', 'Runware API key required for I2I.', {
      lane: 'B',
      captured,
    });
  }

  const binding = resolved.bindings.find((b) => b.provider === 'runware')!;
  const model = toRunwareModelId(binding.provider_model_id);
  const defaults = resolved.config_defaults ?? {};
  const imageSize =
    (typeof defaults.image_size === 'string' && defaults.image_size) || '1024x1024';

  const rw = createRunwareClient({
    apiKey,
    fetchImpl: opts.fetchImpl,
  });

  let image;
  try {
    image = await rw.submitAndPollI2I({
      model,
      prompt,
      imageDataUrl: bytesToDataUrl(imageBytes, imageMime),
      taskUUID: crypto.randomUUID(),
      imageSize,
      outputFormat: 'PNG',
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const { classifyProviderFailure: classify } = await import('../providers/failure-classify');
    const failure_kind = classify(message, { errorCode: 'PROVIDER_EXECUTE_FAILED' });
    return fail(opts.workerId, 'PROVIDER_EXECUTE_FAILED', message, {
      lane: 'B',
      captured,
      details: { failure_kind },
    });
  }

  const mime = image.mime || 'image/png';
  const ext = mime === 'image/jpeg' ? 'jpg' : 'png';
  const artifactKey = `${(opts.artifactPrefix ?? 'artifacts').replace(/\/$/, '')}/i2i/${opts.workerId.replace(/[^a-zA-Z0-9._-]+/g, '_')}/${Date.now()}.${ext}`;
  if (opts.assets) {
    await opts.assets.put(artifactKey, image.bytes, {
      httpMetadata: { contentType: mime },
    });
  }

  const credits = creditsFromCatalogFlat(
    opts.catalog.rate_cards,
    resolved.rate_card_ids,
    1,
  );
  await opts.credits?.onCaptureStep?.(credits, {
    worker_id: opts.workerId,
    step_index: 0,
  });

  return {
    ok: true,
    worker_id: opts.workerId,
    lane: 'B',
    artifact_key: artifactKey,
    mime,
    usage: {
      credits,
      provider: 'runware',
      model_route: resolved.model_route,
      unit: 'image',
      unit_count: 1,
      provider_usage: {
        provider: 'runware',
        model_route: resolved.model_route,
        provider_cost_usd: image.cost,
        image_count: 1,
      },
    },
  };
}

/**
 * Thin Runware outpaint for image_extender workers (seed image → extended canvas).
 */
async function runThinOutpaint(
  opts: ExecuteCatalogWorkerOptions,
  resolved: ResolvedWorkerStep,
  captured: number,
): Promise<ExecuteStepResult> {
  const apiKey = opts.runwareApiKey?.trim();
  if (!apiKey) {
    return fail(opts.workerId, 'RUNWARE_API_KEY_MISSING', 'Runware API key required for outpaint.', {
      lane: 'B',
      captured,
    });
  }

  const imageBytes = opts.input.image_bytes as Uint8Array | undefined;
  const imageMime =
    (typeof opts.input.image_mime === 'string' && opts.input.image_mime) || 'image/png';
  if (!imageBytes || imageBytes.byteLength === 0) {
    return fail(
      opts.workerId,
      'INPUT_REQUIRED',
      'Outpaint requires an image (image_bytes).',
      { lane: 'B', captured },
    );
  }

  const prompt =
    userTextFromInput(opts.input) ||
    resolved.base_prompt ||
    '__BLANK__';

  const defaults = resolved.config_defaults ?? {};
  const config =
    typeof opts.input.config === 'object' && opts.input.config
      ? (opts.input.config as Record<string, unknown>)
      : {};
  const targetSizeStr =
    (typeof config.target_size === 'string' && config.target_size) ||
    (typeof defaults.target_size === 'string' && defaults.target_size) ||
    targetSizeForBrief(prompt, '2048x2048');
  const target = parseSizeSafe(targetSizeStr);

  // Prefer IHDR dims; if unknown, assume square mid size.
  const srcDims = readPngDimensions(imageBytes) ?? { width: 1024, height: 1024 };
  const extents = computeOutpaintExtents({
    srcWidth: srcDims.width,
    srcHeight: srcDims.height,
    targetWidth: target.width,
    targetHeight: target.height,
  });
  if (!extents) {
    return fail(
      opts.workerId,
      'INPUT_REQUIRED',
      'Outpaint target must be larger than source image in at least one dimension.',
      { lane: 'B', captured, details: { src: srcDims, target } },
    );
  }

  await opts.onProgress?.('recovering_outpaint', {
    top: extents.top,
    bottom: extents.bottom,
    left: extents.left,
    right: extents.right,
    width: extents.width,
    height: extents.height,
  });

  const binding = resolved.bindings.find((b) => b.provider === 'runware')!;
  const model = toRunwareModelId(binding.provider_model_id);
  const rw = createRunwareClient({
    apiKey,
    fetchImpl: opts.fetchImpl,
  });

  let result;
  try {
    result = await rw.submitAndPollOutpaint({
      model,
      prompt,
      imageDataUrl: bytesToDataUrl(imageBytes, imageMime),
      taskUUID: crypto.randomUUID(),
      width: extents.width,
      height: extents.height,
      outpaint: {
        top: extents.top,
        bottom: extents.bottom,
        left: extents.left,
        right: extents.right,
      },
      mode: 'fast',
      autoCrop: true,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return fail(opts.workerId, 'PROVIDER_EXECUTE_FAILED', message, {
      lane: 'B',
      captured,
    });
  }

  const artifactKey = `${(opts.artifactPrefix ?? 'artifacts').replace(/\/$/, '')}/outpaint/${opts.workerId.replace(/[^a-zA-Z0-9._-]+/g, '_')}/${Date.now()}.png`;
  if (opts.assets) {
    await opts.assets.put(artifactKey, result.bytes, {
      httpMetadata: { contentType: 'image/png' },
    });
  }

  const credits = creditsFromCatalogFlat(
    opts.catalog.rate_cards,
    resolved.rate_card_ids,
    1,
  );
  await opts.credits?.onCaptureStep?.(credits, {
    worker_id: opts.workerId,
    step_index: 0,
  });

  return {
    ok: true,
    worker_id: opts.workerId,
    lane: 'B',
    artifact_key: artifactKey,
    mime: 'image/png',
    usage: {
      credits,
      provider: 'runware',
      model_route: resolved.model_route,
      unit: 'image',
      unit_count: 1,
      provider_usage: {
        provider: 'runware',
        model_route: resolved.model_route,
        provider_cost_usd: result.cost,
        image_count: 1,
      },
    },
  };
}

async function runThinI2v(
  opts: ExecuteCatalogWorkerOptions,
  resolved: ResolvedWorkerStep,
  captured: number,
): Promise<ExecuteStepResult> {
  const imageBytes = opts.input.image_bytes as Uint8Array | undefined;
  const imageMime =
    (typeof opts.input.image_mime === 'string' && opts.input.image_mime) || 'image/jpeg';
  if (!imageBytes || imageBytes.byteLength === 0) {
    return fail(
      opts.workerId,
      'INPUT_REQUIRED',
      'I2V requires an image (image_bytes / uploaded asset).',
      { lane: 'B', captured },
    );
  }

  const defaults = resolved.config_defaults ?? {};
  const durationRaw = Number(defaults.duration_seconds ?? defaults.duration ?? 5);
  const duration = Math.min(5, Math.max(1, Number.isFinite(durationRaw) ? durationRaw : 5));

  if (opts.mockAiProviders) {
    const bytes = mockMp4Bytes();
    const artifactKey = `${(opts.artifactPrefix ?? 'artifacts').replace(/\/$/, '')}/i2v/${opts.workerId.replace(/[^a-zA-Z0-9._-]+/g, '_')}/${Date.now()}.mp4`;
    if (opts.assets) {
      await opts.assets.put(artifactKey, bytes, {
        httpMetadata: { contentType: 'video/mp4' },
      });
    }
    const credits = creditsFromCatalogFlat(
      opts.catalog.rate_cards,
      resolved.rate_card_ids,
      duration,
    );
    await opts.credits?.onCaptureStep?.(credits, { worker_id: opts.workerId, step_index: 0 });
    return {
      ok: true,
      worker_id: opts.workerId,
      lane: 'B',
      artifact_key: artifactKey,
      mime: 'video/mp4',
      usage: {
        credits,
        provider: 'mock',
        model_route: resolved.model_route,
        unit: 'second',
        unit_count: duration,
        provider_usage: {
          provider: 'mock',
          model_route: resolved.model_route,
          duration_seconds: duration,
        },
      },
    };
  }

  const apiKey = opts.runwareApiKey?.trim();
  if (!apiKey) {
    return fail(opts.workerId, 'RUNWARE_API_KEY_MISSING', 'Runware API key required for I2V.', {
      lane: 'B',
      captured,
    });
  }

  const binding = resolved.bindings.find((b) => b.provider === 'runware')!;
  const model = toRunwareModelId(binding.provider_model_id);
  const resolution =
    (typeof defaults.resolution === 'string' && defaults.resolution) || '480p';
  const prompt =
    userTextFromInput(opts.input) ||
    resolved.base_prompt ||
    'Animate the image with natural motion.';

  const rw = createRunwareClient({
    apiKey,
    fetchImpl: opts.fetchImpl,
  });
  const dataUrl = bytesToDataUrl(imageBytes, imageMime);
  const taskUUID = crypto.randomUUID();

  let video;
  try {
    video = await rw.submitAndPollI2V({
      model,
      prompt,
      imageDataUrl: dataUrl,
      endImageDataUrl: dataUrl,
      taskUUID,
      duration,
      resolution,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return fail(opts.workerId, 'PROVIDER_EXECUTE_FAILED', message, {
      lane: 'B',
      captured,
    });
  }

  const artifactKey = `${(opts.artifactPrefix ?? 'artifacts').replace(/\/$/, '')}/i2v/${opts.workerId.replace(/[^a-zA-Z0-9._-]+/g, '_')}/${Date.now()}.mp4`;
  if (opts.assets) {
    await opts.assets.put(artifactKey, video.bytes, {
      httpMetadata: { contentType: 'video/mp4' },
    });
  }

  const credits = creditsFromCatalogFlat(
    opts.catalog.rate_cards,
    resolved.rate_card_ids,
    duration,
  );

  await opts.credits?.onCaptureStep?.(credits, {
    worker_id: opts.workerId,
    step_index: 0,
  });

  return {
    ok: true,
    worker_id: opts.workerId,
    lane: 'B',
    artifact_key: artifactKey,
    mime: 'video/mp4',
    usage: {
      credits,
      provider: 'runware',
      model_route: resolved.model_route,
      unit: 'second',
      unit_count: duration,
      provider_usage: {
        provider: 'runware',
        model_route: resolved.model_route,
        duration_seconds: duration,
        provider_cost_usd: video.cost,
      },
    },
  };
}

/**
 * Lane C: sequential A/B steps with progressive capture accounting.
 * On mid-fail: returns error + captured_credits_so_far; caller may Release remainder.
 */
export async function executeLaneC(
  opts: ExecuteLaneCOptions,
): Promise<ExecuteStepResult> {
  let captured = 0;
  let lastSuccess: ExecuteStepSuccess | null = null;

  for (let i = 0; i < opts.steps.length; i += 1) {
    const step = opts.steps[i]!;
    const input: ExecuteStepInput = {
      ...(opts.input ?? {}),
      ...(step.input ?? {}),
      // Pass prior markdown forward when present
      ...(lastSuccess?.artifact_text
        ? { prior_report: lastSuccess.artifact_text }
        : {}),
    };

    const result = await executeCatalogWorker({
      catalog: opts.catalog,
      workerId: step.worker_id,
      input,
      assets: opts.assets,
      openRouterApiKey: opts.openRouterApiKey,
      artifactPrefix: opts.artifactPrefix,
      credits: {
        onCaptureStep: async (credits, meta) => {
          await opts.credits?.onCaptureStep?.(credits, {
            ...meta,
            step_index: i,
          });
        },
        onRelease: opts.credits?.onRelease,
        onReserve: opts.credits?.onReserve,
      },
      capturedCreditsSoFar: captured,
    });

    if (!result.ok) {
      await opts.credits?.onRelease?.({
        worker_id: step.worker_id,
        error_code: result.error_code,
      });
      return {
        ...result,
        captured_credits_so_far: captured,
        rerun_hint: 'rerun',
        details: {
          ...result.details,
          failed_step_index: i,
          failed_worker_id: step.worker_id,
        },
      };
    }

    captured = Math.round((captured + result.usage.credits) * 100) / 100;
    lastSuccess = result;
  }

  if (!lastSuccess) {
    return fail('lane-c', 'EMPTY_STEPS', 'Lane C requires at least one step.', {
      lane: 'C',
      captured: 0,
    });
  }

  return {
    ...lastSuccess,
    lane: 'C',
    usage: {
      ...lastSuccess.usage,
      credits: captured,
    },
  };
}
