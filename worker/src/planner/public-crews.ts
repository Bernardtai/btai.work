import { getPublishedCatalog } from '../catalog/store';
import type { CatalogCrew, CatalogWorker } from '../catalog/document-types';
import type { PlannerMatchCrew } from './types';

const PLATFORM_OWNER = 'platform-official';

type UserPublicCrewRow = {
  id: string;
  owner_user_id: string;
  title: string;
  description: string | null;
  steps_json: string | null;
};

function stepRoleLabels(crew: CatalogCrew, workersById: Map<string, CatalogWorker>): string[] {
  if (!Array.isArray(crew.steps)) return [];
  return crew.steps
    .slice()
    .sort((a, b) => a.step_order - b.step_order)
    .map((step) => {
      const worker = workersById.get(step.worker_id);
      const fromStep =
        typeof (step as { worker_display_name?: unknown }).worker_display_name === 'string'
          ? String((step as { worker_display_name: string }).worker_display_name).trim()
          : '';
      if (fromStep) return fromStep;
      return (
        worker?.role_title?.trim() ||
        worker?.display_name?.trim() ||
        worker?.display_name_en?.trim() ||
        'Worker'
      );
    });
}

function describeOfficialCrew(crew: CatalogCrew, workersById: Map<string, CatalogWorker>): string {
  const titleEn = typeof crew.title_en === 'string' ? crew.title_en.trim() : '';
  const artifact =
    typeof crew.output_artifact_type === 'string' ? crew.output_artifact_type.trim() : '';
  const roles = stepRoleLabels(crew, workersById);
  const parts = [
    titleEn && titleEn !== crew.title ? titleEn : '',
    artifact ? `output: ${artifact}` : '',
    roles.length > 0 ? `roles: ${roles.join(' → ')}` : '',
  ].filter(Boolean);
  return parts.join(' · ') || 'Official published crew';
}

function parseUserStepRoles(stepsJson: string | null): string[] {
  if (!stepsJson) return [];
  try {
    const parsed = JSON.parse(stepsJson) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((step) => {
        if (!step || typeof step !== 'object') return '';
        const label = (step as { role_label?: unknown }).role_label;
        return typeof label === 'string' ? label.trim() : '';
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}

/**
 * Thin A2: official published ∪ all opt-in public my-crews.
 * Private my-crews never appear. Role-forward DTO only (no model IDs).
 */
export async function listPublicCrews(
  db: D1Database,
  viewerUserId: string,
  opts?: { environment?: string },
): Promise<PlannerMatchCrew[]> {
  const published = await getPublishedCatalog(db, { environment: opts?.environment });
  const workersById = new Map(
    (published.payload.workers ?? []).map((worker) => [worker.id, worker]),
  );

  const official: PlannerMatchCrew[] = (published.payload.crews ?? [])
    .filter((crew) => crew.executable === true)
    .map((crew) => ({
      id: crew.id,
      title: (crew.title_en?.trim() || crew.title?.trim() || crew.id) as string,
      description: describeOfficialCrew(crew, workersById),
      source: 'official' as const,
    }));

  const userRows = await db
    .prepare(
      `SELECT id, owner_user_id, title, description, steps_json
       FROM crews
       WHERE owner_user_id != ?
         AND visibility = 'public'
         AND status != 'archived'
       ORDER BY updated_at DESC
       LIMIT 100`,
    )
    .bind(PLATFORM_OWNER)
    .all<UserPublicCrewRow>();

  const publicMine: PlannerMatchCrew[] = (userRows.results ?? []).map((row) => {
    const roles = parseUserStepRoles(row.steps_json);
    const base = (row.description ?? '').trim();
    const description = [base, roles.length > 0 ? `roles: ${roles.join(' → ')}` : '']
      .filter(Boolean)
      .join(' · ');
    return {
      id: row.id,
      title: row.title,
      description: description || 'Public my-crew',
      source: 'user_public' as const,
      is_mine: row.owner_user_id === viewerUserId,
    };
  });

  return [...official, ...publicMine];
}
