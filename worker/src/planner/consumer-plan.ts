/**
 * Consumer-facing crew plan sanitization.
 * Internal WorkerInstruction prompts stay in DB for execution;
 * chat/API responses expose display_summary only.
 */

import type { PlannerCrewPlanStep, PlannerResult } from './types';

const INTERNAL_PROMPT_RE =
  /\b(CONSTRAINTS|ACCEPTANCE|USER_DATA|Planner refinement:|PRIOR_STEP_SUMMARY|READS:|WRITES:)\b/i;

export function looksLikeWorkerInstructionPrompt(prompt: string | null | undefined): boolean {
  if (!prompt) return false;
  return (
    INTERNAL_PROMPT_RE.test(prompt) ||
    /^STEP\s+\d+/m.test(prompt) ||
    prompt.includes('<USER_DATA>')
  );
}

function clip(text: string, max: number): string {
  const t = text.trim().replace(/\s+/g, ' ');
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1)}…`;
}

function extractTaskBody(prompt: string): string | null {
  const taskMatch = prompt.match(/\bTASK:\s*\n([\s\S]*?)(?=\n<USER_DATA>|\nPlanner refinement:|$)/i);
  if (taskMatch?.[1]?.trim()) {
    const body = taskMatch[1].trim();
    if (!looksLikeWorkerInstructionPrompt(body) || !/^STEP\s+\d+/m.test(body)) {
      return clip(body.replace(/Planner refinement:\s*/gi, ''), 180);
    }
  }
  // First non-meta line after stripping known headers.
  const lines = prompt
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .filter(
      (l) =>
        !/^STEP\s+\d+/i.test(l) &&
        !/^(GOAL|READS|WRITES|CONSTRAINTS|ACCEPTANCE|PRIOR_STEP_SUMMARY|Planner refinement):/i.test(
          l,
        ) &&
        !/^[-•]/.test(l) &&
        !/^<\/?USER_DATA>$/i.test(l) &&
        !/^topic:|^style:|^scale:|^deliverable:/i.test(l),
    );
  return lines[0] ? clip(lines[0], 180) : null;
}

function modalityHint(step: {
  expected_output?: string;
  writes?: string[];
  reads?: string[];
}): string {
  const expected = (step.expected_output ?? '').toLowerCase();
  if (expected.includes('image') || expected.includes('png') || expected.includes('jpeg')) {
    return '圖片';
  }
  if (expected.includes('pdf') || expected.includes('document')) return '文件';
  if (expected.includes('video') || expected.includes('mp4')) return '影片';
  if (expected.includes('text') || expected.includes('markdown')) return '文字';
  const writes = (step.writes ?? []).join(' ');
  if (/image|png|jpg/i.test(writes)) return '圖片';
  if (/pdf|doc/i.test(writes)) return '文件';
  const reads = (step.reads ?? []).join(' ');
  if (reads.includes('user_input') && /image|transform|edit|style/i.test(writes + expected)) {
    return '圖片';
  }
  return '';
}

/**
 * Human-readable step summary for consumer UI (no system constraints / IDs).
 */
export function buildWorkerDisplaySummary(step: {
  role_label?: string;
  prompt?: string;
  reads?: string[];
  writes?: string[];
  expected_output?: string;
  display_summary?: string;
}): string {
  if (step.display_summary?.trim()) return clip(step.display_summary, 200);

  const role = step.role_label?.trim() || 'Worker';
  const modality = modalityHint(step);
  const task = step.prompt ? extractTaskBody(step.prompt) : null;
  const inputHint =
    step.reads?.includes('user_input') && modality === '圖片'
      ? '編輯上傳圖片'
      : step.reads?.length
        ? `讀取 ${step.reads.join('、')}`
        : null;
  const outputHint = step.writes?.length
    ? `輸出 ${modality || step.writes.join('、')}`
    : modality
      ? `輸出 ${modality}`
      : null;

  if (task && !looksLikeWorkerInstructionPrompt(task)) {
    return clip([role, task].filter(Boolean).join(' · '), 200);
  }

  const parts = [role, inputHint, outputHint].filter(Boolean);
  // Avoid "Role · Role"
  const deduped = parts.filter((p, i, arr) => arr.findIndex((x) => x === p) === i);
  return clip(deduped.join(' · ') || role, 200);
}

export function sanitizeCrewPlanStepForConsumer(
  step: PlannerCrewPlanStep,
): PlannerCrewPlanStep {
  const display_summary = buildWorkerDisplaySummary(step);
  return {
    worker_ref: step.worker_ref,
    ...(step.role_label ? { role_label: step.role_label } : {}),
    display_summary,
    ...(step.reads?.length ? { reads: step.reads } : {}),
    ...(step.writes?.length ? { writes: step.writes } : {}),
    // Intentionally omit prompt — execution reads from persisted crew steps.
  };
}

export function sanitizePlannerResultForConsumer(result: PlannerResult): PlannerResult {
  if (result.kind === 'need_clarification') {
    const rec = result.recommended_choice_id?.trim();
    const options = result.options?.map((o) => ({
      id: o.id,
      label: o.label,
      ...(rec && o.id === rec ? { recommended: true as const } : o.recommended ? { recommended: true as const } : {}),
    }));
    return {
      kind: 'need_clarification',
      questions: result.questions,
      ...(result.question ? { question: result.question } : {}),
      ...(result.recommendation ? { recommendation: result.recommendation } : {}),
      ...(rec ? { recommended_choice_id: rec } : {}),
      ...(options?.length ? { options } : {}),
      ...(result.brief_field ? { brief_field: result.brief_field } : {}),
      build_crew_cta: false,
      ...(typeof result.confidence === 'number' ? { confidence: result.confidence } : {}),
      // Omit brief patch from consumer payload (internal IntentBrief state).
    };
  }
  if (result.kind !== 'crew_plan') return result;
  return {
    ...result,
    steps: result.steps.map(sanitizeCrewPlanStepForConsumer),
  };
}
