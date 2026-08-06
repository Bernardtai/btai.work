import { getPublishedCatalog } from '../catalog/store';
import type { MyCrew, MyCrewStepInput } from '../crews/types';
import { CrewValidationError } from '../crews/service';
import type { GeoPolicyContext } from '../geo';
import {
  ensureStepArtifactContracts,
  resolveMyCrewStepsForExecution,
} from '../pricing/my-crew-quote';

/**
 * Post-save / pre-persist validation for My Crew steps.
 * Enforces runtime_ready allowlist + sequential artifact handoff + geo (when enforce).
 */
export async function assertValidMyCrewSteps(
  db: D1Database,
  steps: MyCrewStepInput[] | undefined,
  opts?: {
    environment?: string;
    title?: string;
    geo?: GeoPolicyContext | null;
  },
): Promise<void> {
  if (steps === undefined) return;
  if (steps.length === 0) return;

  const published = await getPublishedCatalog(db, { environment: opts?.environment });
  const provisional: MyCrew = {
    id: 'crew_validate',
    slug: 'user.validate',
    title: opts?.title ?? 'validate',
    description: '',
    icon: '🎬',
    visibility: 'private',
    status: 'draft',
    step_count: steps.length,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    steps: ensureStepArtifactContracts(
      steps.map((step, index) => ({
        id: step.id ?? `step-${index + 1}`,
        step_order: index + 1,
        worker_ref: step.worker_ref,
        ...(step.role_label ? { role_label: step.role_label } : {}),
        ...(step.prompt ? { prompt: step.prompt } : {}),
        ...(step.reads ? { reads: step.reads } : {}),
        ...(step.writes ? { writes: step.writes } : {}),
        ...(step.config ? { config: step.config } : {}),
      })),
    ),
  };

  const resolved = await resolveMyCrewStepsForExecution(published.payload, provisional, {
    geo: opts?.geo ?? null,
  });
  if (!resolved.ok) {
    throw new CrewValidationError(resolved.code, resolved.message, resolved.details ?? null);
  }
}
