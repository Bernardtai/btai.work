/**
 * Document image assistant — one FLUX 2×2 sheet → up to 4 cropped stills.
 * Live path keeps JPEG (PDF DCTDecode). Mock path stays PNG.
 * Separate from graphic_designer N-loop (that path still asks for one image per call).
 */

import { decodeJpegToRgba, encodeJpegRgba, isJpeg } from '../skills/handlers/jpeg-decode';
import { decodePngRgba, encodePngRgba } from '../skills/handlers/png-fit';
import {
  cropSheet2x2Rgba,
  selectRealSheetPanels,
  SHEET_DEFAULT_SIZE,
  sliceSheet2x2Detailed,
} from '../skills/handlers/slice-sheet-2x2';
import { runWorkersAiStill } from '../providers/image/workers-ai';
import { stillRejectReason } from '../providers/image/still-quality';
import { resolveWorkersAiInferenceMode } from '../providers/workers-ai-mode';
import { creditsFromCatalogFlat } from './credits';
import { composeT2iPositivePrompt } from '../planner/step-context';
import type {
  ExecuteCatalogWorkerOptions,
  ExecuteStepFailure,
  ExecuteStepResult,
  ExtraArtifact,
  ResolvedWorkerStep,
} from './types';

export const DOC_IMAGE_ASSISTANT_WORKER_ID =
  'doc_image_assistant.junior.flux-1-schnell-sheet';
export const DOC_IMAGE_SHEET_MAX = 4;

export function isDocImageSheetWorker(resolved: ResolvedWorkerStep): boolean {
  if (resolved.worker.id.startsWith('doc_image_assistant.')) return true;
  const opts = resolved.abilities?.options as Record<string, unknown> | undefined;
  return opts?.sheet_pack === '2x2';
}

/** Sheet packer: default 4, hard max 4. Never uses illustrated sequential N=2. */
export function parseSheetPanelCount(prompt: string): number {
  if (/品質[樣样]本|quality[\s-]?sample/i.test(prompt)) {
    return DOC_IMAGE_SHEET_MAX;
  }
  const explicit = /(?:數量|数量|count)[:\s]*(\d+)/i.exec(prompt);
  if (explicit) {
    const n = parseInt(explicit[1]!, 10);
    if (!Number.isFinite(n) || n < 1) return 1;
    return Math.min(DOC_IMAGE_SHEET_MAX, n);
  }
  return DOC_IMAGE_SHEET_MAX;
}

function sheetPanelCaptions(basePrompt: string, n: number): string[] {
  const cleaned = basePrompt.replace(/(?:數量|数量|count)[:\s]*\d+/gi, '').trim();
  const numbered = cleaned.split(
    /(?=(?:^|\n)\s*(?:\d+[.\)、]|圖[一二三四五六七八九十]|图[一二三四五六七八九十]|[一二三四五六]、))/,
  );
  const parts = numbered.map((p) => p.trim()).filter((p) => p.length > 8);
  if (parts.length >= n) return parts.slice(0, n);
  if (n <= 1) return [cleaned];
  const labels = /[\u4e00-\u9fff]/.test(cleaned)
    ? ['總覽', '細節', '另一角度', '特寫']
    : ['overview', 'detail view', 'alternate angle', 'close-up'];
  return Array.from({ length: n }, (_, i) => `${cleaned}\n(${labels[i % labels.length]})`);
}

export function composeDocImageSheetPrompt(basePrompt: string, panelCount: number): string {
  const n = Math.min(DOC_IMAGE_SHEET_MAX, Math.max(1, panelCount));
  const slices = sheetPanelCaptions(basePrompt, n);
  const slots = ['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const;
  const lines = slots.map((slot, i) => {
    if (i < n && slices[i]) {
      return `Panel ${i + 1} (${slot}): ${slices[i]}`;
    }
    return `Panel ${i + 1} (${slot}): solid white empty cell, no objects.`;
  });

  return [
    'Create ONE square 1024x1024 contact sheet on a pure white background.',
    'Strict 2x2 grid of four equal panels. Keep a clean gap; do not merge scenes.',
    'No text, numbers, letters, labels, captions, watermarks, logos, or UI chrome in any panel.',
    'Each panel is a complete, separate illustration. Objects must not cross the grid lines.',
    'Do not draw numbered frames or written titles.',
    ...lines,
  ].join('\n');
}

function failSheet(
  workerId: string,
  errorCode: string,
  errorMessage: string,
  captured: number,
  details?: Record<string, unknown>,
): ExecuteStepFailure {
  return {
    ok: false,
    worker_id: workerId,
    lane: 'B',
    error_code: errorCode,
    error_message: errorMessage,
    captured_credits_so_far: captured,
    rerun_hint: 'edit_input',
    details,
  };
}

async function buildMockSheetPng(panelCount: number): Promise<Uint8Array> {
  const size = SHEET_DEFAULT_SIZE;
  const rgba = new Uint8Array(size * size * 4);
  const cell = size / 2;
  const colors: Array<[number, number, number]> = [
    [220, 40, 40],
    [40, 180, 60],
    [40, 80, 220],
    [230, 160, 20],
  ];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const col = x < cell ? 0 : 1;
      const row = y < cell ? 0 : 1;
      const idx = row * 2 + col;
      const rgb = idx < panelCount ? colors[idx]! : ([255, 255, 255] as [number, number, number]);
      rgba[i] = rgb[0];
      rgba[i + 1] = rgb[1];
      rgba[i + 2] = rgb[2];
      rgba[i + 3] = 255;
    }
  }
  return encodePngRgba({ width: size, height: size, rgba });
}

/**
 * One Cloudflare T2I call, crop 2×2, return N≤4 images.
 * Capture = 1 provider image (not 4×). Crop/fulfillment failure → no silent retry.
 */
export async function runDocImageSheetT2i(
  opts: ExecuteCatalogWorkerOptions,
  resolved: ResolvedWorkerStep,
  captured: number,
): Promise<ExecuteStepResult> {
  const userText =
    (typeof opts.input.text === 'string' && opts.input.text) ||
    (typeof opts.input.markdown === 'string' && opts.input.markdown) ||
    '';
  const basePromptText = resolved.base_prompt || '';
  const rawPrompt = userText || basePromptText;
  const basePrompt = composeT2iPositivePrompt(rawPrompt);
  if (!basePrompt.trim()) {
    return failSheet(opts.workerId, 'INPUT_REQUIRED', '文件插圖需要文字說明。', captured);
  }

  const combinedHints = [userText, basePromptText].filter(Boolean).join('\n');
  const panelCount = parseSheetPanelCount(combinedHints);
  const sheetPrompt = composeDocImageSheetPrompt(basePrompt, panelCount);

  const prefix = (opts.artifactPrefix ?? 'artifacts').replace(/\/$/, '');
  const safeId = opts.workerId.replace(/[^a-zA-Z0-9._-]+/g, '_');

  const persistPanels = async (
    panels: Array<{ bytes: Uint8Array }>,
    mime: 'image/png' | 'image/jpeg',
  ): Promise<{ primaryKey: string; extra: ExtraArtifact[] }> => {
    const extra: ExtraArtifact[] = [];
    let primaryKey = '';
    const ext = mime === 'image/jpeg' ? 'jpg' : 'png';
    for (let i = 0; i < panels.length; i++) {
      const key = `${prefix}/t2i/${safeId}/${Date.now()}_${i + 1}.${ext}`;
      if (opts.assets) {
        await opts.assets.put(key, panels[i]!.bytes, {
          httpMetadata: { contentType: mime },
        });
      }
      if (i === 0) primaryKey = key;
      else extra.push({ artifact_key: key, mime, label: `圖 ${i + 1}` });
    }
    return { primaryKey, extra };
  };

  const finishOk = async (
    panels: Array<{ bytes: Uint8Array }>,
    provider: string,
    _width: number,
    _height: number,
    mime: 'image/png' | 'image/jpeg' = 'image/png',
  ): Promise<ExecuteStepResult> => {
    if (panels.length === 0) {
      return failSheet(
        opts.workerId,
        'FULFILLMENT_UNMET',
        '插圖裁切後沒有可用畫面（空白格或裁切失敗）。不會自動重試。',
        captured,
        { recovery_reason: 'sheet_empty', panel_count: panelCount },
      );
    }
    const stored = await persistPanels(panels, mime);
    const credits = creditsFromCatalogFlat(opts.catalog.rate_cards, resolved.rate_card_ids, 1);
    await opts.credits?.onCaptureStep?.(credits, { worker_id: opts.workerId, step_index: 0 });
    return {
      ok: true,
      worker_id: opts.workerId,
      lane: 'B',
      artifact_key: stored.primaryKey,
      mime,
      usage: {
        credits,
        provider,
        model_route: resolved.model_route,
        unit: 'image',
        unit_count: 1,
        provider_usage: {
          provider,
          model_route: resolved.model_route,
          image_count: 1,
        },
      },
      ...(stored.extra.length > 0 ? { extra_artifacts: stored.extra } : {}),
    };
  };

  if (opts.mockAiProviders) {
    try {
      const mockSheet = await buildMockSheetPng(panelCount);
      const detailed = await sliceSheet2x2Detailed(mockSheet);
      const real = selectRealSheetPanels(detailed, panelCount);
      return finishOk(real, 'mock', SHEET_DEFAULT_SIZE, SHEET_DEFAULT_SIZE);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return failSheet(opts.workerId, 'FULFILLMENT_UNMET', message, captured, {
        recovery_reason: 'sheet_crop_failed',
      });
    }
  }

  const cfBinding = resolved.bindings.find((b) => (b.provider || '').toLowerCase() === 'workers-ai');
  const inferenceMode = resolveWorkersAiInferenceMode(opts.workersAiInferenceMode);
  const mayCallCf = Boolean(cfBinding?.provider_model_id) && inferenceMode !== 'off';
  if (!mayCallCf || !opts.workersAi) {
    return failSheet(
      opts.workerId,
      'WORKERS_AI_BINDING_MISSING',
      '文件插圖助手需要 Workers AI 綁定。',
      captured,
    );
  }

  let width = SHEET_DEFAULT_SIZE;
  let height = SHEET_DEFAULT_SIZE;
  try {
    const still = await runWorkersAiStill({
      ai: opts.workersAi,
      prompt: sheetPrompt,
      skipPngEncode: true,
    });
    width = still.width;
    height = still.height;
    const rgba =
      still.jpeg && isJpeg(still.jpeg)
        ? decodeJpegToRgba(still.jpeg)
        : await decodePngRgba(still.png);
    const crops = cropSheet2x2Rgba(rgba);
    const real = selectRealSheetPanels(crops, panelCount);
    const panels = real.map((c) => ({ bytes: encodeJpegRgba(c.rgba) }));
    return finishOk(panels, 'workers-ai', width, height, 'image/jpeg');
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/SHEET_|FULFILLMENT|crop/i.test(message)) {
      return failSheet(opts.workerId, 'FULFILLMENT_UNMET', message, captured, {
        recovery_reason: 'sheet_crop_failed',
        width,
        height,
      });
    }
    const { classifyProviderFailure: classify } = await import('../providers/failure-classify');
    return failSheet(opts.workerId, 'PROVIDER_EXECUTE_FAILED', message, captured, {
      failure_kind: classify(message, { errorCode: 'PROVIDER_EXECUTE_FAILED' }),
      still_reject: /UNUSABLE|empty|tiny/i.test(message)
        ? message
        : stillRejectReason(new Uint8Array()),
      provider: 'workers-ai',
    });
  }
}
