/**
 * Same-session RunContext for continuation / minimal local rerun.
 */

export type RunContextV1 = {
  version: 1;
  last_task_id?: string;
  last_crew_id?: string;
  last_crew_version?: number;
  /** Active Quote for Start reuse (preview only — never implies Reserve). */
  last_quote_id?: string;
  last_quote_expires_at?: string;
  checkpoints: Array<{
    step_order: number;
    worker_ref: string;
    artifact_id: string;
    mime: string;
    content_hash?: string;
  }>;
  step_summaries: Array<{ step_order: number; summary: string }>;
  final_output_summary?: string;
  latest_failure?: Record<string, unknown> | null;
  /**
   * Task Contract Lite dual-write (compat projection). Optional — old sessions omit.
   * Authority for new path = confirmation_receipt when present.
   */
  task_contract_lite?: Record<string, unknown> | null;
  confirmation_receipt?: Record<string, unknown> | null;
};

export type ChangeScope =
  | 'format_only'
  | 'image_only'
  | 'writer_and_downstream'
  | 'full';

export function emptyRunContext(): RunContextV1 {
  return {
    version: 1,
    checkpoints: [],
    step_summaries: [],
    latest_failure: null,
  };
}

export function parseRunContext(raw: string | null | undefined): RunContextV1 {
  if (!raw?.trim()) return emptyRunContext();
  try {
    const parsed = JSON.parse(raw) as RunContextV1;
    if (parsed?.version !== 1) return emptyRunContext();
    return {
      version: 1,
      last_task_id: parsed.last_task_id,
      last_crew_id: parsed.last_crew_id,
      last_crew_version: parsed.last_crew_version,
      last_quote_id: parsed.last_quote_id,
      last_quote_expires_at: parsed.last_quote_expires_at,
      checkpoints: Array.isArray(parsed.checkpoints) ? parsed.checkpoints : [],
      step_summaries: Array.isArray(parsed.step_summaries) ? parsed.step_summaries : [],
      final_output_summary: parsed.final_output_summary,
      latest_failure: parsed.latest_failure ?? null,
      task_contract_lite:
        parsed.task_contract_lite && typeof parsed.task_contract_lite === 'object'
          ? (parsed.task_contract_lite as Record<string, unknown>)
          : null,
      confirmation_receipt:
        parsed.confirmation_receipt && typeof parsed.confirmation_receipt === 'object'
          ? (parsed.confirmation_receipt as Record<string, unknown>)
          : null,
    };
  } catch {
    return emptyRunContext();
  }
}

export function classifyChangeScope(text: string): ChangeScope {
  const t = text.trim();
  if (
    /轉\s*docx|转\s*docx|改成\s*docx|改成\s*pdf|換成\s*pdf|换成\s*pdf|换\s*格式|換\s*格式|format\s*only|export\s*as/i.test(
      t,
    )
  ) {
    return 'format_only';
  }
  if (/換圖|换图|換插圖|换插图|replace\s*image|new\s*illustration/i.test(t)) {
    return 'image_only';
  }
  if (/改短|縮短|改寫|改写|rewrite|shorter|expand/i.test(t)) {
    return 'writer_and_downstream';
  }
  return 'full';
}

/** Earliest step to rebuild given change scope + checkpoints. */
export function earliestRebuildStep(
  scope: ChangeScope,
  checkpoints: RunContextV1['checkpoints'],
): number {
  if (!checkpoints.length) return 1;
  if (scope === 'format_only') {
    const assembler = checkpoints.find(
      (c) =>
        c.mime === 'application/pdf' ||
        c.mime.includes('wordprocessingml') ||
        /assembl/i.test(c.worker_ref),
    );
    return assembler?.step_order ?? checkpoints[checkpoints.length - 1]!.step_order;
  }
  if (scope === 'image_only') {
    const designer = checkpoints.find((c) => c.mime.startsWith('image/'));
    return designer?.step_order ?? 1;
  }
  if (scope === 'writer_and_downstream') {
    return checkpoints[0]?.step_order ?? 1;
  }
  return 1;
}
