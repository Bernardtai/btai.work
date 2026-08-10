/**
 * Client helpers for HITL recovery offers.
 * Auto-chain without consent is NOT the product path.
 */

export type RecoveryReason =
  | 'size_reject'
  | 'wrong_aspect'
  | 'need_extend'
  | 'provider_error'
  | 'retry_same'
  | 'replan_remaining'
  | 'edit_requirement';

export type RecoveryCandidateOption = {
  worker_ref: string;
  role_label: string;
  cost_credits: number | null;
  cost_unknown: boolean;
  is_failed?: boolean;
};

export type RecoveryOfferView = {
  summary: string;
  reason: RecoveryReason;
  error_code?: string | null;
  error_message?: string | null;
  target_aspect?: string;
  /** Prior successful artifact ids preserved across failure. */
  preserved_artifact_ids?: string[];
  /** Typed envelope fields for NEEDS_REQUOTE routing (no class-based inference). */
  failure_envelope?: {
    error_code?: string;
    failure_kind?: string;
    needs_requote?: boolean;
    completed_artifact_ids?: string[];
    recovery_choices?: Array<'retry_same' | 'replan_remaining' | 'edit_requirement'>;
  } | null;
  /** Failed task id for server-side replan_remaining. */
  task_id?: string | null;
  /** Opaque swap candidates (excludes failed worker). */
  swap_candidates: RecoveryCandidateOption[];
  /** True when envelope offered replan but no alternate image worker. */
  no_swap_available: boolean;
  options: Array<{
    id: string;
    label: string;
  }>;
};

export const RECOVERY_SWAP_PREFIX = 'recovery_swap:';

export function swapChoiceId(workerRef: string): string {
  return `${RECOVERY_SWAP_PREFIX}${workerRef}`;
}

export function parseSwapChoiceId(choiceId: string): string | null {
  if (!choiceId.startsWith(RECOVERY_SWAP_PREFIX)) return null;
  const ref = choiceId.slice(RECOVERY_SWAP_PREFIX.length).trim();
  return ref || null;
}

/** Infer recovery reason from task / execute error surfaces. */
export function inferRecoveryReason(opts: {
  error_code?: string | null;
  error_message?: string | null;
  recovery_choice?: string | null;
}): RecoveryReason {
  if (opts.recovery_choice === 'replan_remaining') return 'replan_remaining';
  if (opts.recovery_choice === 'edit_requirement') return 'edit_requirement';
  const code = (opts.error_code ?? '').toUpperCase();
  const msg = (opts.error_message ?? '').toLowerCase();

  if (code === 'FULFILLMENT_UNMET' || /aspect|比例|expected\s*9/.test(msg)) {
    return 'wrong_aspect';
  }
  if (
    /pixel|image\s*size|width|height|3[,.]?686|dimension/.test(msg) ||
    (code === 'PROVIDER_EXECUTE_FAILED' && /size|pixel|dimension/.test(msg))
  ) {
    return 'size_reject';
  }
  if (/outpaint|extend|擴邊|外擴/.test(msg)) {
    return 'need_extend';
  }
  if (
    code === 'INPUT_REQUIRED' ||
    code === 'PROVIDER_EXECUTE_FAILED' ||
    code === 'PROVIDER_CONFIG_MISSING' ||
    code === 'PROVIDER_TEMPORARY' ||
    code.startsWith('PROVIDER_')
  ) {
    return 'provider_error';
  }
  if (
    code === 'TASK_TIMEOUT' ||
    code === 'STEP_TIMEOUT' ||
    code === 'TOOL_TIMEOUT' ||
    /timeout|逾時|超时|wall-clock|exceeded/.test(msg)
  ) {
    return 'retry_same';
  }
  return 'retry_same';
}

export function formatCandidateCostLabel(
  c: Pick<RecoveryCandidateOption, 'cost_credits' | 'cost_unknown'>,
  locale: 'en' | 'zh-TW' | 'zh-CN' = 'zh-TW',
): string {
  if (c.cost_unknown || c.cost_credits == null) {
    return locale === 'en' ? 'cost unknown' : locale === 'zh-CN' ? '成本未知' : '成本未知';
  }
  const n = Number(c.cost_credits);
  const rounded = Number.isFinite(n) ? (Math.round(n * 100) / 100).toString() : String(c.cost_credits);
  return locale === 'en' ? `~${rounded} Credits` : `約 ${rounded} Credits`;
}

export function formatSwapOptionLabel(
  c: RecoveryCandidateOption,
  locale: 'en' | 'zh-TW' | 'zh-CN' = 'zh-TW',
): string {
  const cost = formatCandidateCostLabel(c, locale);
  if (locale === 'en') {
    return `Swap to ${c.role_label} (${cost}; new Quote)`;
  }
  if (locale === 'zh-CN') {
    return `改换：${c.role_label}（${cost}，需新报价）`;
  }
  return `改換：${c.role_label}（${cost}，需新報價）`;
}

/** Build POST body for replan_remaining (explicit approval + optional swap). */
export function buildReplanRemainingRequestBody(opts: {
  approval?: boolean;
  text?: string;
  asset_ids?: string[];
  replacement_worker_ref?: string | null;
}): {
  approval: boolean;
  replacement_worker_ref?: string;
  input?: { text?: string; asset_ids?: string[] };
} {
  const approval = opts.approval !== false;
  const body: {
    approval: boolean;
    replacement_worker_ref?: string;
    input?: { text?: string; asset_ids?: string[] };
  } = { approval };
  const ref = opts.replacement_worker_ref?.trim();
  if (ref) body.replacement_worker_ref = ref;
  if (opts.text !== undefined || opts.asset_ids !== undefined) {
    body.input = {
      ...(opts.text !== undefined ? { text: opts.text } : {}),
      ...(opts.asset_ids !== undefined ? { asset_ids: opts.asset_ids } : {}),
    };
  }
  return body;
}

/** Map 409 / replan API errors to role-forward user copy (no provider/model ids). */
export function mapReplanApiError(opts: {
  code?: string | null;
  message?: string | null;
  locale?: 'en' | 'zh-TW' | 'zh-CN';
}): string {
  const locale = opts.locale ?? 'zh-TW';
  const code = (opts.code ?? '').toUpperCase();
  const copy =
    locale === 'en'
      ? {
          REPLAN_NO_CANDIDATE:
            'No compatible image worker is available to swap. Retry the same path, remove illustrations, or edit the requirement.',
          REPLAN_CANDIDATE_INVALID:
            'That swap candidate is no longer valid. Refresh the task and pick again.',
          REPLAN_CANDIDATE_NOT_READY:
            'That worker is not ready right now. Pick another candidate or retry later.',
          REPLAN_CANDIDATE_INCOMPATIBLE:
            'That worker is not compatible for this image step.',
          REPLAN_CANDIDATE_UNHEALTHY:
            'That worker is temporarily unavailable. Pick another candidate or retry later.',
          REPLAN_APPROVAL_REQUIRED:
            'Please confirm again to create a new Quote for the remaining steps.',
          REPLAN_HANDOFF_INVALID:
            'Prior checkpoint cannot hand off to the remaining steps. Edit the requirement or retry from the start.',
          REPLAN_TASK_NOT_FAILED: 'This task is not in a failed state.',
          REPLAN_NO_REMAINDER: 'There are no remaining steps to replan.',
          default: opts.message?.trim() || 'Could not replan remaining steps.',
        }
      : locale === 'zh-CN'
        ? {
            REPLAN_NO_CANDIDATE:
              '目前没有可改换的相容影像 Worker。请重试同一路径、改成无需插图，或修改需求。',
            REPLAN_CANDIDATE_INVALID: '该候选项已失效，请刷新任务后重新选择。',
            REPLAN_CANDIDATE_NOT_READY: '该 Worker 目前不可用，请改选其他候选或稍后再试。',
            REPLAN_CANDIDATE_INCOMPATIBLE: '该 Worker 与此影像步骤不相容。',
            REPLAN_CANDIDATE_UNHEALTHY: '该 Worker 暂时不可用，请改选其他候选或稍后再试。',
            REPLAN_APPROVAL_REQUIRED: '请再次确认以建立剩余步骤的新报价。',
            REPLAN_HANDOFF_INVALID:
              '先前检查点无法衔接剩余步骤。请修改需求或从头重试。',
            REPLAN_TASK_NOT_FAILED: '此任务不是失败状态。',
            REPLAN_NO_REMAINDER: '没有可重规划的剩余步骤。',
            default: opts.message?.trim() || '无法重规划剩余步骤。',
          }
        : {
            REPLAN_NO_CANDIDATE:
              '目前沒有可改換的相容影像 Worker。請重試同一路徑、改成無需插圖，或修改需求。',
            REPLAN_CANDIDATE_INVALID: '該候補已失效，請重新整理任務後再選一次。',
            REPLAN_CANDIDATE_NOT_READY: '該 Worker 目前不可用，請改選其他候補或稍後再試。',
            REPLAN_CANDIDATE_INCOMPATIBLE: '該 Worker 與此影像步驟不相容。',
            REPLAN_CANDIDATE_UNHEALTHY: '該 Worker 暫時不可用，請改選其他候補或稍後再試。',
            REPLAN_APPROVAL_REQUIRED: '請再次確認以建立剩餘步驟的新報價。',
            REPLAN_HANDOFF_INVALID:
              '先前檢查點無法銜接剩餘步驟。請修改需求或從頭重試。',
            REPLAN_TASK_NOT_FAILED: '此任務不是失敗狀態。',
            REPLAN_NO_REMAINDER: '沒有可重規劃的剩餘步驟。',
            default: opts.message?.trim() || '無法重規劃剩餘步驟。',
          };

  if (code in copy && code !== 'default') {
    return copy[code as keyof typeof copy];
  }
  return copy.default;
}

/** Assert consumer payloads never leak model/provider/catalog ids. */
export function assertNoModelLeakage(payload: unknown): string[] {
  const blob = JSON.stringify(payload ?? {});
  const leaks: string[] = [];
  const patterns: Array<[RegExp, string]> = [
    [/openrouter/i, 'openrouter'],
    [/runware/i, 'runware'],
    [/deepseek/i, 'deepseek'],
    [/seedream/i, 'seedream'],
    [/seedance/i, 'seedance'],
    [/gemini-/i, 'gemini-'],
    [/graphic_designer\./i, 'graphic_designer.'],
    [/image_extender\./i, 'image_extender.'],
    [/writer\.[a-z]/i, 'writer.'],
  ];
  for (const [re, name] of patterns) {
    if (re.test(blob)) leaks.push(name);
  }
  return leaks;
}

export function buildLocalRecoveryOffer(opts: {
  error_code?: string | null;
  error_message?: string | null;
  locale?: 'en' | 'zh-TW' | 'zh-CN';
  task_id?: string | null;
  failure_envelope?: {
    recovery_choices?: Array<'retry_same' | 'replan_remaining' | 'edit_requirement'>;
    completed_artifact_ids?: string[];
    message?: string;
    failed_worker_ref?: string;
    candidate_worker_refs?: string[];
    candidate_options?: RecoveryCandidateOption[];
    error_code?: string;
    failure_kind?: string;
    needs_requote?: boolean;
  } | null;
}): RecoveryOfferView {
  const reason = inferRecoveryReason({
    error_code: opts.error_code,
    error_message: opts.error_message,
  });
  const locale = opts.locale ?? 'zh-TW';
  const msg = (opts.error_message ?? opts.failure_envelope?.message ?? '').trim();
  const preserved = opts.failure_envelope?.completed_artifact_ids ?? [];
  const choices = opts.failure_envelope?.recovery_choices ?? ['retry_same'];
  const failedRef = opts.failure_envelope?.failed_worker_ref ?? null;

  const rawOptions = opts.failure_envelope?.candidate_options ?? [];
  const fromOptions = rawOptions.filter(
    (c) => c.worker_ref && c.worker_ref !== failedRef && !c.is_failed,
  );
  // Fallback: opaque refs only (no role) when options missing but refs present.
  const fromRefs = (opts.failure_envelope?.candidate_worker_refs ?? [])
    .filter((r) => r && r !== failedRef)
    .filter((r) => !fromOptions.some((c) => c.worker_ref === r))
    .map((worker_ref) => ({
      worker_ref,
      role_label: locale === 'en' ? 'Image worker' : '影像 Worker',
      cost_credits: null as number | null,
      cost_unknown: true,
    }));
  const swap_candidates = [...fromOptions, ...fromRefs];
  const no_swap_available =
    choices.includes('replan_remaining') && swap_candidates.length === 0;

  const copy =
    locale === 'en'
      ? {
          wrong_aspect:
            'The image does not match the requested aspect. Add an Image Converter step to crop/fit, then Run again?',
          size_reject:
            'The provider rejected the image size. Retry the same Crew? (Size is clamped before submit — no silent paid extras.)',
          need_extend:
            'The canvas is short of the target size. Add an Image Extender (outpaint) step, then Run again?',
          provider_error: msg
            ? `Run failed: ${msg}. Retry, swap a compatible image worker, or replan remaining? Prior artifacts are kept.`
            : 'Run failed. Retry, swap a compatible image worker, or replan remaining? Prior artifacts are kept.',
          retry_same: msg
            ? `Run failed: ${msg}. Retry the same steps? Prior artifacts are kept.`
            : 'Run failed. Retry the same steps? Prior artifacts are kept.',
          no_swap:
            ' No compatible alternate image worker is available right now — retry same, remove illustrations, or edit.',
          yes_fix: 'Yes, add a fix step',
          yes_retry: 'Yes, retry same',
          yes_replan: 'Replan remaining (same worker; new Quote)',
          yes_edit: 'Edit requirement',
          no: 'No, stop here',
        }
      : locale === 'zh-CN'
        ? {
            wrong_aspect:
              '图片比例与需求不符。要不要加「图片转档」裁切／适配后，再按一次执行？',
            size_reject:
              '供应商拒绝了尺寸。要不要用同一 Crew 再试？（送出前会校正尺寸，不会静默加购其他 Worker。）',
            need_extend: '画布不够目标尺寸。要不要加「影像延伸」外扩后，再按一次执行？',
            provider_error: msg
              ? `执行失败：${msg}。可重试、改换相容影像 Worker，或重规划剩余步骤；先前产物会保留。`
              : '执行失败。可重试、改换相容影像 Worker，或重规划剩余步骤；先前产物会保留。',
            retry_same: msg
              ? `执行失败：${msg}。要再试同一路径吗？先前产物会保留。`
              : '执行失败。要再试同一路径吗？先前产物会保留。',
            no_swap: ' 目前没有可改换的相容影像 Worker — 请重试同一路径、去掉插图，或修改需求。',
            yes_fix: '好，加一步修好',
            yes_retry: '好，再试同一路径',
            yes_replan: '重规划剩余（同一人；需新报价）',
            yes_edit: '修改需求',
            no: '先不要',
          }
        : {
            wrong_aspect:
              '圖片比例與需求不符。要不要加「圖片轉檔員」裁切／適配後，再按一次執行？',
            size_reject:
              '供應商拒絕了尺寸。要不要用同一 Crew 再試？（送出前會校正尺寸，不會靜默加購其他 Worker。）',
            need_extend: '畫布不夠目標尺寸。要不要加「影像延伸員」外擴後，再按一次執行？',
            provider_error: msg
              ? `執行失敗：${msg}。可重試、改換相容影像 Worker，或重規劃剩餘步驟；先前產物會保留。`
              : '執行失敗。可重試、改換相容影像 Worker，或重規劃剩餘步驟；先前產物會保留。',
            retry_same: msg
              ? `執行失敗：${msg}。要再試同一路徑嗎？先前產物會保留。`
              : '執行失敗。要再試同一路徑嗎？先前產物會保留。',
            no_swap: ' 目前沒有可改換的相容影像 Worker — 請重試同一路徑、去掉插圖，或修改需求。',
            yes_fix: '好，加一步修好',
            yes_retry: '好，再試同一路徑',
            yes_replan: '重規劃剩餘（同一人；需新報價）',
            yes_edit: '修改需求',
            no: '先不要',
          };

  let summary =
    reason === 'wrong_aspect'
      ? copy.wrong_aspect
      : reason === 'size_reject'
        ? copy.size_reject
        : reason === 'need_extend'
          ? copy.need_extend
          : reason === 'provider_error'
            ? copy.provider_error
            : copy.retry_same;
  if (no_swap_available && choices.includes('replan_remaining')) {
    summary += copy.no_swap;
  }

  const options: RecoveryOfferView['options'] = [];
  if (reason === 'wrong_aspect' || reason === 'need_extend') {
    options.push({ id: 'recovery_yes', label: copy.yes_fix });
  } else if (choices.includes('retry_same')) {
    options.push({ id: 'recovery_yes', label: copy.yes_retry });
  }
  for (const c of swap_candidates.slice(0, 4)) {
    options.push({
      id: swapChoiceId(c.worker_ref),
      label: formatSwapOptionLabel(c, locale),
    });
  }
  if (choices.includes('replan_remaining')) {
    options.push({ id: 'recovery_replan', label: copy.yes_replan });
  }
  if (choices.includes('edit_requirement')) {
    options.push({ id: 'recovery_edit', label: copy.yes_edit });
  }
  options.push({ id: 'recovery_no', label: copy.no });

  return {
    summary,
    reason,
    error_code: opts.error_code,
    error_message: opts.error_message,
    target_aspect: reason === 'wrong_aspect' ? '9:16' : undefined,
    preserved_artifact_ids: preserved,
    failure_envelope: opts.failure_envelope
      ? {
          error_code: opts.failure_envelope.error_code ?? opts.error_code ?? undefined,
          failure_kind: opts.failure_envelope.failure_kind,
          needs_requote: opts.failure_envelope.needs_requote,
          completed_artifact_ids: preserved,
          recovery_choices: choices,
        }
      : null,
    task_id: opts.task_id ?? null,
    swap_candidates,
    no_swap_available,
    options,
  };
}

/** Map My Crew steps → planner crew_plan step shape for sequence UI. */
export function myCrewStepsToPlannerSteps(
  steps: Array<{
    worker_ref: string;
    role_label?: string;
    prompt?: string;
    reads?: string[];
    writes?: string[];
  }>,
): Array<{
  worker_ref: string;
  role_label?: string;
  prompt?: string;
  reads?: string[];
  writes?: string[];
}> {
  return steps.map((s) => ({
    worker_ref: s.worker_ref,
    ...(s.role_label ? { role_label: s.role_label } : {}),
    ...(s.prompt ? { prompt: s.prompt } : {}),
    ...(s.reads ? { reads: s.reads } : {}),
    ...(s.writes ? { writes: s.writes } : {}),
  }));
}
