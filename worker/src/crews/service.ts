import type {
  CreateMyCrewInput,
  CrewVisibility,
  MyCrew,
  MyCrewStep,
  MyCrewStepInput,
  MyCrewSummary,
  UpdateMyCrewInput,
  UserCrewStatus,
} from './types';

const PLATFORM_OWNER = 'platform-official';
const VISIBILITIES = new Set<CrewVisibility>(['private', 'public']);
const STATUSES = new Set<UserCrewStatus>(['draft', 'published', 'archived']);

type CrewRow = {
  id: string;
  owner_user_id: string;
  title: string;
  status: string;
  slug: string | null;
  description: string | null;
  icon: string | null;
  visibility: string | null;
  steps_json: string | null;
  is_favorite?: number | null;
  favorited_at?: string | null;
  created_at: string;
  updated_at: string;
};

export class CrewValidationError extends Error {
  constructor(
    public code: string,
    message: string,
    public details: unknown = null,
  ) {
    super(message);
    this.name = 'CrewValidationError';
  }
}

function nowIso(): string {
  return new Date().toISOString();
}

function slugifyTitle(title: string): string {
  const ascii = title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return ascii || `crew-${Date.now().toString(36)}`;
}

async function uniqueSlug(db: D1Database, ownerUserId: string, base: string): Promise<string> {
  const root = `user.${base}`;
  const existing = await db
    .prepare(
      `SELECT slug FROM crews
       WHERE owner_user_id = ? AND slug = ?
       LIMIT 1`,
    )
    .bind(ownerUserId, root)
    .first<{ slug: string }>();
  if (!existing) return root;

  let n = 2;
  for (;;) {
    const candidate = `${root}-${n}`;
    const row = await db
      .prepare(
        `SELECT slug FROM crews
         WHERE owner_user_id = ? AND slug = ?
         LIMIT 1`,
      )
      .bind(ownerUserId, candidate)
      .first<{ slug: string }>();
    if (!row) return candidate;
    n += 1;
  }
}

function parseSteps(raw: string | null): MyCrewStep[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((step): step is Record<string, unknown> => Boolean(step) && typeof step === 'object')
      .map((step, index) => ({
        id: typeof step.id === 'string' ? step.id : `step-${index + 1}`,
        step_order:
          typeof step.step_order === 'number' && Number.isFinite(step.step_order)
            ? step.step_order
            : index + 1,
        worker_ref: typeof step.worker_ref === 'string' ? step.worker_ref : '',
        ...(typeof step.role_label === 'string' ? { role_label: step.role_label } : {}),
        ...(typeof step.prompt === 'string' ? { prompt: step.prompt } : {}),
        ...(Array.isArray(step.reads)
          ? {
              reads: step.reads.filter((id): id is string => typeof id === 'string' && id.trim().length > 0),
            }
          : {}),
        ...(Array.isArray(step.writes)
          ? {
              writes: step.writes.filter(
                (id): id is string => typeof id === 'string' && id.trim().length > 0,
              ),
            }
          : {}),
        ...(step.config && typeof step.config === 'object' && !Array.isArray(step.config)
          ? { config: step.config as Record<string, unknown> }
          : {}),
      }))
      .filter((step) => step.worker_ref.length > 0)
      .sort((a, b) => a.step_order - b.step_order)
      .map((step, index) => ({ ...step, step_order: index + 1 }));
  } catch {
    return [];
  }
}

function normalizeSteps(inputs: MyCrewStepInput[] | undefined): MyCrewStep[] {
  if (!inputs) return [];
  return inputs.map((step, index) => {
    const workerRef = step.worker_ref?.trim();
    if (!workerRef) {
      throw new CrewValidationError('VALIDATION_ERROR', 'Each step requires worker_ref.');
    }
    const reads = Array.isArray(step.reads)
      ? step.reads.map((id) => id.trim()).filter(Boolean)
      : undefined;
    const writes = Array.isArray(step.writes)
      ? step.writes.map((id) => id.trim()).filter(Boolean)
      : undefined;
    return {
      id: step.id?.trim() || `step-${crypto.randomUUID().slice(0, 8)}`,
      step_order: index + 1,
      worker_ref: workerRef,
      ...(step.role_label !== undefined ? { role_label: step.role_label } : {}),
      ...(step.prompt !== undefined ? { prompt: step.prompt } : {}),
      ...(reads ? { reads } : {}),
      ...(writes ? { writes } : {}),
      ...(step.config !== undefined ? { config: step.config } : {}),
    };
  });
}

function rowToCrew(row: CrewRow, includeSteps: boolean): MyCrew | MyCrewSummary {
  const steps = parseSteps(row.steps_json);
  const visibility: CrewVisibility =
    row.visibility === 'public' ? 'public' : 'private';
  const status: UserCrewStatus = STATUSES.has(row.status as UserCrewStatus)
    ? (row.status as UserCrewStatus)
    : 'draft';

  const isFavorite = Number(row.is_favorite ?? 0) === 1;
  const favoritedAt =
    isFavorite && typeof row.favorited_at === 'string' && row.favorited_at.trim()
      ? row.favorited_at
      : null;

  const base: MyCrewSummary = {
    id: row.id,
    slug: row.slug ?? row.id,
    title: row.title,
    description: row.description ?? '',
    icon: row.icon ?? '🎬',
    visibility,
    status,
    step_count: steps.length,
    is_favorite: isFavorite,
    favorited_at: favoritedAt,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };

  if (!includeSteps) return base;
  return { ...base, steps };
}

function assertVisibility(value: string | undefined): CrewVisibility | undefined {
  if (value === undefined) return undefined;
  if (!VISIBILITIES.has(value as CrewVisibility)) {
    throw new CrewValidationError('VALIDATION_ERROR', 'visibility must be private or public.');
  }
  return value as CrewVisibility;
}

function assertStatus(value: string | undefined): UserCrewStatus | undefined {
  if (value === undefined) return undefined;
  if (!STATUSES.has(value as UserCrewStatus)) {
    throw new CrewValidationError(
      'VALIDATION_ERROR',
      'status must be draft, published, or archived.',
    );
  }
  return value as UserCrewStatus;
}

export async function listMyCrews(db: D1Database, ownerUserId: string): Promise<MyCrewSummary[]> {
  const result = await db
    .prepare(
      `SELECT id, owner_user_id, title, status, slug, description, icon, visibility, steps_json,
              is_favorite, favorited_at, created_at, updated_at
       FROM crews
       WHERE owner_user_id = ?
         AND owner_user_id != ?
       ORDER BY is_favorite DESC, favorited_at DESC, updated_at DESC`,
    )
    .bind(ownerUserId, PLATFORM_OWNER)
    .all<CrewRow>();

  return (result.results ?? []).map((row) => rowToCrew(row, false) as MyCrewSummary);
}

export async function getMyCrew(
  db: D1Database,
  ownerUserId: string,
  crewId: string,
): Promise<MyCrew | null> {
  const row = await db
    .prepare(
      `SELECT id, owner_user_id, title, status, slug, description, icon, visibility, steps_json,
              is_favorite, favorited_at, created_at, updated_at
       FROM crews
       WHERE id = ?
         AND owner_user_id = ?
         AND owner_user_id != ?
       LIMIT 1`,
    )
    .bind(crewId, ownerUserId, PLATFORM_OWNER)
    .first<CrewRow>();

  if (!row) return null;
  return rowToCrew(row, true) as MyCrew;
}

/** Resolve owned My Crew by primary id or slug (Run page uses slug in URL). */
export async function getMyCrewByIdOrSlug(
  db: D1Database,
  ownerUserId: string,
  idOrSlug: string,
): Promise<MyCrew | null> {
  const byId = await getMyCrew(db, ownerUserId, idOrSlug);
  if (byId) return byId;

  const row = await db
    .prepare(
      `SELECT id, owner_user_id, title, status, slug, description, icon, visibility, steps_json,
              is_favorite, favorited_at, created_at, updated_at
       FROM crews
       WHERE slug = ?
         AND owner_user_id = ?
         AND owner_user_id != ?
       LIMIT 1`,
    )
    .bind(idOrSlug, ownerUserId, PLATFORM_OWNER)
    .first<CrewRow>();

  if (!row) return null;
  return rowToCrew(row, true) as MyCrew;
}

export async function createMyCrew(
  db: D1Database,
  ownerUserId: string,
  input: CreateMyCrewInput,
): Promise<MyCrew> {
  const title = input.title?.trim();
  if (!title) {
    throw new CrewValidationError('VALIDATION_ERROR', 'title is required.');
  }

  const visibility = assertVisibility(input.visibility) ?? 'private';
  const status = assertStatus(input.status) ?? 'draft';
  const steps = normalizeSteps(input.steps);
  const id = `crew_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const slug = await uniqueSlug(db, ownerUserId, slugifyTitle(title));
  const description = (input.description ?? '').trim();
  const icon = (input.icon ?? '🎬').trim() || '🎬';
  const ts = nowIso();
  const stepsJson = JSON.stringify(steps);

  await db
    .prepare(
      `INSERT INTO crews (
         id, owner_user_id, title, status, slug, executable,
         description, icon, visibility, steps_json, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      id,
      ownerUserId,
      title,
      status,
      slug,
      steps.length > 0 ? 1 : 0,
      description,
      icon,
      visibility,
      stepsJson,
      ts,
      ts,
    )
    .run();

  // Version row kept for schema compatibility (official crews use versions).
  await db
    .prepare(
      `INSERT INTO crew_versions (id, crew_id, version, published_at, created_at)
       VALUES (?, ?, 1, NULL, ?)`,
    )
    .bind(`cv-${id}-v1`, id, ts)
    .run();

  const created = await getMyCrew(db, ownerUserId, id);
  if (!created) throw new Error('CREW_CREATE_FAILED');
  return created;
}

export async function updateMyCrew(
  db: D1Database,
  ownerUserId: string,
  crewId: string,
  input: UpdateMyCrewInput,
): Promise<MyCrew | null> {
  const existing = await getMyCrew(db, ownerUserId, crewId);
  if (!existing) return null;

  const title =
    input.title !== undefined ? input.title.trim() : existing.title;
  if (!title) {
    throw new CrewValidationError('VALIDATION_ERROR', 'title is required.');
  }

  const visibility = assertVisibility(input.visibility) ?? existing.visibility;
  const status = assertStatus(input.status) ?? existing.status;
  const description =
    input.description !== undefined
      ? input.description.trim()
      : existing.description;
  const icon =
    input.icon !== undefined
      ? input.icon.trim() || '🎬'
      : existing.icon;
  const steps =
    input.steps !== undefined ? normalizeSteps(input.steps) : existing.steps;
  const ts = nowIso();

  await db
    .prepare(
      `UPDATE crews
       SET title = ?, status = ?, description = ?, icon = ?, visibility = ?,
           steps_json = ?, executable = ?, updated_at = ?
       WHERE id = ? AND owner_user_id = ?`,
    )
    .bind(
      title,
      status,
      description,
      icon,
      visibility,
      JSON.stringify(steps),
      steps.length > 0 ? 1 : 0,
      ts,
      crewId,
      ownerUserId,
    )
    .run();

  return getMyCrew(db, ownerUserId, crewId);
}

/**
 * Idempotent favorite / unfavorite for an owned My Crew.
 * Official / other-user crews resolve to null (caller maps to 404).
 */
export async function setMyCrewFavorite(
  db: D1Database,
  ownerUserId: string,
  crewId: string,
  favorite: boolean,
): Promise<MyCrew | null> {
  const existing = await getMyCrew(db, ownerUserId, crewId);
  if (!existing) return null;

  if (favorite) {
    if (existing.is_favorite) return existing;
    const ts = nowIso();
    await db
      .prepare(
        `UPDATE crews
         SET is_favorite = 1, favorited_at = ?, updated_at = ?
         WHERE id = ? AND owner_user_id = ?`,
      )
      .bind(ts, ts, crewId, ownerUserId)
      .run();
  } else {
    if (!existing.is_favorite) return existing;
    const ts = nowIso();
    await db
      .prepare(
        `UPDATE crews
         SET is_favorite = 0, favorited_at = NULL, updated_at = ?
         WHERE id = ? AND owner_user_id = ?`,
      )
      .bind(ts, crewId, ownerUserId)
      .run();
  }

  return getMyCrew(db, ownerUserId, crewId);
}

export async function deleteMyCrew(
  db: D1Database,
  ownerUserId: string,
  crewId: string,
): Promise<boolean> {
  const existing = await getMyCrew(db, ownerUserId, crewId);
  if (!existing) return false;

  await db
    .prepare(`DELETE FROM crews WHERE id = ? AND owner_user_id = ?`)
    .bind(crewId, ownerUserId)
    .run();
  return true;
}
