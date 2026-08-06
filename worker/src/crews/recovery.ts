/**
 * HITL recovery: append one fix step to a My Crew after user consent.
 * See tasks/plan-image-fulfillment-recovery.md
 */

import { opaqueWorkerRef } from '../catalog/projection';
import { getPublishedCatalog } from '../catalog/store';
import type { CatalogDocument } from '../catalog/document-types';
import { assertValidMyCrewSteps } from './validate-steps';
import { updateMyCrew, CrewValidationError, getMyCrew } from './service';
import type { MyCrew, MyCrewStep } from './types';

export type RecoveryReason =
  | 'size_reject'
  | 'wrong_aspect'
  | 'need_extend'
  | 'provider_error'
  | 'retry_same';

export type AppendRecoveryInput = {
  reason: RecoveryReason | string;
  error_code?: string;
  error_message?: string;
  target_aspect?: string;
  /** Prevent double-append of the same recovery worker. */
  allow_duplicate?: boolean;
};

export type AppendRecoveryResult = {
  crew: MyCrew;
  appended: boolean;
  appended_step: MyCrewStep | null;
  strategy: 'append_fit' | 'append_outpaint' | 'retry_same' | 'none';
  offer_summary: string;
};

function findWorker(catalog: CatalogDocument, id: string) {
  return catalog.workers.find((w) => w.id === id && w.status !== 'retired');
}

function isRuntimeReady(catalog: CatalogDocument, id: string): boolean {
  const w = findWorker(catalog, id);
  return Boolean(w && w.runtime_ready === true);
}

/** Map failure signals → recovery strategy (one step max). */
export function pickRecoveryStrategy(input: AppendRecoveryInput): {
  strategy: AppendRecoveryResult['strategy'];
  workerId: string | null;
  roleLabel: string;
  prompt: string;
  config?: Record<string, unknown>;
  offer_summary: string;
} {
  const code = (input.error_code ?? '').toUpperCase();
  const reason = String(input.reason || '').toLowerCase();
  const msg = (input.error_message ?? '').toLowerCase();
  const aspect =
    (typeof input.target_aspect === 'string' && input.target_aspect) ||
    (reason.includes('9:16') ? '9:16' : null) ||
    '9:16';

  if (
    reason === 'wrong_aspect' ||
    code === 'FULFILLMENT_UNMET' ||
    /aspect|比例|9\s*[:：\/]\s*16|wallpaper/.test(msg)
  ) {
    return {
      strategy: 'append_fit',
      workerId: 'image_converter.utility.local',
      roleLabel: '圖片轉檔員',
      prompt: `Crop/fit the previous image to ${aspect} (cover). Do not regenerate creatively.`,
      config: {
        output_format: 'png',
        fit_mode: 'cover',
        aspect_ratio: aspect,
      },
      offer_summary: `產出比例與需求不符（目標 ${aspect}）。可加「圖片轉檔員」裁切／適配後再跑一次。`,
    };
  }

  if (reason === 'need_extend' || /outpaint|extend|擴邊|外擴/.test(msg)) {
    return {
      strategy: 'append_outpaint',
      workerId: 'image_extender.utility.runware',
      roleLabel: '影像延伸員',
      prompt: 'Extend/outpaint the previous image to the target canvas size.',
      config: {
        target_size: '1440x2560',
      },
      offer_summary: '畫布不足，可加「影像延伸員」向外延伸後再跑一次。',
    };
  }

  if (
    reason === 'size_reject' ||
    /pixel|image\s*size|width|height/.test(msg) ||
    code === 'PROVIDER_EXECUTE_FAILED'
  ) {
    if (/positivePrompt|3000|prompt.{0,20}too long|config_content/i.test(msg + reason)) {
      return {
        strategy: 'retry_same',
        workerId: null,
        roleLabel: '',
        prompt: '',
        offer_summary:
          '影像步驟設定／提示過長或不相容（config）。可改用其他相容影像 Worker（同階或更便宜）並重新報價，或去掉插圖後重跑；先前 Markdown 成品會保留。不會靜默扣款重試。',
      };
    }
    // Preventive clamp already applied on next Run — no silent paid loop; retry same crew.
    return {
      strategy: 'retry_same',
      workerId: null,
      roleLabel: '',
      prompt: '',
      offer_summary:
        '執行失敗（可能是尺寸／供應商暫時不可用）。可重試同一人、或選其他健康的影像 Worker（需新 Quote）；不會靜默加購。',
    };
  }

  if (reason === 'retry_same' || reason === 'provider_error') {
    return {
      strategy: 'retry_same',
      workerId: null,
      roleLabel: '',
      prompt: '',
      offer_summary: '執行尚未完成。要再試一次同一個 Crew 嗎？',
    };
  }

  return {
    strategy: 'retry_same',
    workerId: null,
    roleLabel: '',
    prompt: '',
    offer_summary: input.error_message?.trim()
      ? `失敗：${input.error_message.trim()}。要再試一次嗎？`
      : '執行失敗。要再試一次嗎？',
  };
}

export async function appendRecoveryStep(
  db: D1Database,
  ownerUserId: string,
  crewId: string,
  input: AppendRecoveryInput,
  opts?: { environment?: string },
): Promise<AppendRecoveryResult> {
  const existing = await getMyCrew(db, ownerUserId, crewId);
  if (!existing) {
    throw new CrewValidationError('NOT_FOUND', 'Crew not found.');
  }

  const published = await getPublishedCatalog(db, { environment: opts?.environment });
  const picked = pickRecoveryStrategy(input);

  if (picked.strategy === 'retry_same' || !picked.workerId) {
    return {
      crew: existing,
      appended: false,
      appended_step: null,
      strategy: 'retry_same',
      offer_summary: picked.offer_summary,
    };
  }

  if (!isRuntimeReady(published.payload, picked.workerId)) {
    throw new CrewValidationError(
      'WORKER_NOT_READY',
      `Recovery worker ${picked.workerId} is not runtime_ready.`,
    );
  }

  const workerRef = await opaqueWorkerRef(picked.workerId);
  const steps = [...(existing.steps ?? [])];
  const already = steps.some(
    (s) =>
      s.worker_ref === workerRef ||
      (s.role_label === picked.roleLabel && s.prompt === picked.prompt),
  );
  if (already && !input.allow_duplicate) {
    return {
      crew: existing,
      appended: false,
      appended_step: null,
      strategy: picked.strategy,
      offer_summary: picked.offer_summary,
    };
  }

  const prevWrite =
    steps.length > 0 ? `step_${steps.length}_output` : 'user_input';
  const nextOrder = steps.length + 1;
  const appended_step: MyCrewStep = {
    id: `step-recovery-${crypto.randomUUID().slice(0, 8)}`,
    step_order: nextOrder,
    worker_ref: workerRef,
    role_label: picked.roleLabel,
    prompt: picked.prompt,
    reads: [prevWrite],
    writes: [`step_${nextOrder}_output`],
    ...(picked.config ? { config: picked.config } : {}),
  };

  const nextSteps = [...steps, appended_step];
  await assertValidMyCrewSteps(db, nextSteps, {
    environment: opts?.environment,
    title: existing.title,
  });

  const crew = await updateMyCrew(db, ownerUserId, crewId, { steps: nextSteps });
  if (!crew) {
    throw new CrewValidationError('NOT_FOUND', 'Crew not found after update.');
  }

  return {
    crew,
    appended: true,
    appended_step,
    strategy: picked.strategy,
    offer_summary: picked.offer_summary,
  };
}

/** Build chat-facing offer copy + pill ids (no side effects). */
export function buildRecoveryOffer(input: AppendRecoveryInput): {
  summary: string;
  options: Array<{ id: string; label: string }>;
  strategy: AppendRecoveryResult['strategy'];
} {
  const picked = pickRecoveryStrategy(input);
  return {
    summary: picked.offer_summary,
    strategy: picked.strategy,
    options: [
      {
        id: 'recovery_yes',
        label:
          picked.strategy === 'retry_same'
            ? '好，再試一次'
            : '好，加一步修好',
      },
      { id: 'recovery_no', label: '先不要' },
    ],
  };
}
