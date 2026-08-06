/**
 * Build list-item output type fields from session row + optional batched lookups.
 * Avoids N+1 by accepting preloaded crew/task maps.
 */

import type { SessionBrief } from '../planner/session-brief';
import type { RunContextV1 } from './run-context';
import {
  resolveChatOutputType,
  type ChatOutputCrewPlanStepHint,
  type ResolvedChatOutputType,
} from './output-type';

export type SessionOutputTypeFields = {
  output_mime_type: string | null;
  expected_output_type: string | null;
};

function finalArtifactFromRunContext(
  runContext: RunContextV1 | null | undefined,
): { mime_type: string; filename?: string } | null {
  const checkpoints = runContext?.checkpoints ?? [];
  if (!checkpoints.length) return null;
  // Only treat as succeeded final when there is no open latest_failure blocking completion,
  // or when checkpoints exist after a prior success (partial recovery still has prior mimes).
  const maxOrder = Math.max(...checkpoints.map((c) => c.step_order));
  const finals = checkpoints.filter((c) => c.step_order === maxOrder && c.mime?.trim());
  const last = finals[finals.length - 1];
  if (!last?.mime) return null;
  return { mime_type: last.mime };
}

function crewFinalStepHint(
  steps: Array<{
    step_order?: number;
    writes?: string[];
    config?: Record<string, unknown> | null;
  }> | null | undefined,
): ChatOutputCrewPlanStepHint | null {
  if (!steps?.length) return null;
  const sorted = [...steps].sort(
    (a, b) => (a.step_order ?? 0) - (b.step_order ?? 0),
  );
  const last = sorted[sorted.length - 1];
  if (!last) return null;
  const expected =
    typeof last.config?.expected_output === 'string'
      ? last.config.expected_output
      : null;
  return {
    expected_output: expected,
    writes: last.writes ?? null,
    output_mime: null,
  };
}

/**
 * Priority a→e using structured session metadata (+ optional batch maps).
 */
export function resolveSessionOutputTypeFields(input: {
  runContext?: RunContextV1 | null;
  brief?: SessionBrief | null;
  taskExpectedOutput?: string | null;
  crewSteps?: Array<{
    step_order?: number;
    writes?: string[];
    config?: Record<string, unknown> | null;
  }> | null;
}): SessionOutputTypeFields {
  const resolved: ResolvedChatOutputType = resolveChatOutputType({
    finalArtifact: finalArtifactFromRunContext(input.runContext),
    taskExpectedOutput: input.taskExpectedOutput ?? null,
    crewPlanFinalStep: crewFinalStepHint(input.crewSteps),
    brief: input.brief
      ? {
          deliverable: input.brief.deliverable,
          deliverables: input.brief.deliverables,
          constraints: input.brief.constraints,
        }
      : null,
  });

  return {
    output_mime_type: resolved.mimeType,
    expected_output_type: resolved.expectedOutputType,
  };
}

/** Extract expected_output from quote execution_snapshot final step (catalog / my crew). */
export function expectedOutputFromExecutionSnapshot(
  snapshot: unknown,
): string | null {
  if (!snapshot || typeof snapshot !== 'object') return null;
  const snap = snapshot as Record<string, unknown>;
  const plans = Array.isArray(snap.step_plans)
    ? (snap.step_plans as Array<Record<string, unknown>>)
    : Array.isArray(snap.crew_steps)
      ? (snap.crew_steps as Array<Record<string, unknown>>)
      : [];
  if (!plans.length) return null;
  const sorted = [...plans].sort(
    (a, b) => Number(a.step_order ?? 0) - Number(b.step_order ?? 0),
  );
  const last = sorted[sorted.length - 1];
  if (!last) return null;
  const config =
    last.config && typeof last.config === 'object' && !Array.isArray(last.config)
      ? (last.config as Record<string, unknown>)
      : null;
  if (typeof config?.expected_output === 'string' && config.expected_output.trim()) {
    return config.expected_output.trim();
  }
  if (typeof last.expected_output === 'string' && last.expected_output.trim()) {
    return last.expected_output.trim();
  }
  return null;
}
