/**
 * Project a verify-able CrewDraftPlan from OfficialCrewDefinition steps.
 * Maps contract worker_ids → allowlist opaque refs (production plan contract).
 */

import { opaqueWorkerRef } from '../catalog/projection';
import { projectCrewDefinition } from '../crew-lifecycle/definition';
import type { CrewDraftPlan, PlannerWorkerContext } from '../planner/types';

export async function planFromOfficialCrewDefinition(
  crewId: string,
  allowlist: PlannerWorkerContext[],
  summary: string,
): Promise<CrewDraftPlan | null> {
  let def;
  try {
    def = projectCrewDefinition(crewId as never);
  } catch {
    return null;
  }
  if (!def.steps.length) return null;

  const steps: CrewDraftPlan['steps'] = [];
  for (const s of def.steps) {
    const ref = await opaqueWorkerRef(s.worker_id);
    const ctx = allowlist.find((w) => w.worker_ref === ref);
    if (!ctx) {
      // Fallback: match by worker id fragment in role/tags (opaque miss)
      const frag = s.worker_id.split('.')[0] ?? s.worker_id;
      const fuzzy = allowlist.find(
        (w) =>
          w.role_title.toLowerCase().includes(frag.replace(/_/g, ' ')) ||
          (w.search_tags ?? []).some((t) => t.includes(frag)),
      );
      if (!fuzzy) return null;
      steps.push({
        worker_ref: fuzzy.worker_ref,
        role_label: fuzzy.role_title,
        prompt: `${summary}\n\nCONSTRAINTS: follow official crew honesty; no provider leak.`,
        reads: ['user_input'],
        writes: [`step-${s.step_order}.out`],
      });
      continue;
    }
    steps.push({
      worker_ref: ctx.worker_ref,
      role_label: ctx.role_title,
      prompt: `${summary}\n\nCONSTRAINTS: follow official crew honesty; no provider leak.`,
      reads: ['user_input'],
      writes: [`step-${s.step_order}.out`],
    });
  }

  return {
    title: def.id.replace(/^official\./, '').slice(0, 80),
    description: def.target_outcome.slice(0, 200),
    steps,
  };
}
