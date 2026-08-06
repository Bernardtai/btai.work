import { CATALOG_VERSION } from './constants';
import type { CrewDetail, CrewStep, CrewSummary, WorkerDetail, WorkerSummary } from './types';

interface WorkerRow {
  id: string;
  title: string;
  display_name_en: string | null;
  modality: string | null;
  tier: string | null;
  output_type: string | null;
  catalog_tier: string | null;
  version: number;
  price_profile_key: string | null;
  route_tier: string | null;
  executable: number;
  capability: string | null;
  fixed_credits: number | null;
  minimum_credits: number | null;
}

interface CrewRow {
  id: string;
  title: string;
  title_en: string | null;
  executable: number;
  output_artifact_type: string | null;
  estimated_credits_standard: number | null;
  version: number;
  step_count: number;
}

interface CrewStepRow {
  step_order: number;
  worker_id: string;
  worker_title: string;
  fixed_credits: number | null;
  minimum_credits: number | null;
}

const WORKER_SELECT = `
  SELECT
    w.id,
    w.title,
    w.display_name_en,
    w.modality,
    w.tier,
    w.output_type,
    w.catalog_tier,
    wv.version,
    wv.price_profile_key,
    wv.route_tier,
    wv.executable,
    pp.capability,
    pp.fixed_credits_per_unit AS fixed_credits,
    pp.minimum_credits
  FROM workers w
  INNER JOIN worker_versions wv ON wv.worker_id = w.id AND wv.published_at IS NOT NULL
  LEFT JOIN price_profiles pp ON pp.key = wv.price_profile_key
  WHERE w.visibility = 'official'
    AND w.status = 'published'
`;

function mapWorker(row: WorkerRow): WorkerSummary {
  const estimated =
    row.fixed_credits ?? row.minimum_credits ?? undefined;

  return {
    id: row.id,
    title: row.title,
    display_name: row.title,
    display_name_en: row.display_name_en ?? undefined,
    capability: row.capability ?? row.modality ?? 'text',
    tier: row.tier ?? undefined,
    modality: row.modality ?? undefined,
    route_tier: row.route_tier ?? 'standard',
    price_profile_key: row.price_profile_key ?? 'utility_included',
    executable: row.executable === 1,
    catalog_tier: row.catalog_tier ?? undefined,
    estimated_credits: estimated ?? undefined,
  };
}

function mapCrew(row: CrewRow, stepCredits: number[]): CrewSummary {
  const minFromSteps = stepCredits.reduce((sum, value) => sum + value, 0);
  const standard = row.estimated_credits_standard ?? minFromSteps;

  return {
    id: row.id,
    title: row.title,
    description: row.title_en ? `${row.title_en}` : undefined,
    executable: row.executable === 1,
    step_count: row.step_count,
    output_artifact_type: row.output_artifact_type ?? undefined,
    estimated_credits_min: standard || minFromSteps,
    estimated_credits_max: minFromSteps > standard ? minFromSteps : standard || undefined,
  };
}

export function getCatalogVersion(): string {
  return CATALOG_VERSION;
}

export async function listWorkers(
  db: D1Database,
  executableOnly = false,
): Promise<WorkerSummary[]> {
  let sql = `${WORKER_SELECT} ORDER BY w.id`;
  if (executableOnly) {
    sql = `${WORKER_SELECT} AND wv.executable = 1 ORDER BY w.id`;
  }

  const result = await db.prepare(sql).all<WorkerRow>();
  return (result.results ?? []).map(mapWorker);
}

export async function getWorker(
  db: D1Database,
  workerId: string,
): Promise<WorkerDetail | null> {
  const row = await db
    .prepare(`${WORKER_SELECT} AND w.id = ? LIMIT 1`)
    .bind(workerId)
    .first<WorkerRow>();

  if (!row) return null;

  return {
    ...mapWorker(row),
    version: row.version,
  };
}

export async function listCrews(
  db: D1Database,
  executableOnly = false,
): Promise<CrewSummary[]> {
  let sql = `
    SELECT
      c.id,
      c.title,
      c.title_en,
      c.executable,
      c.output_artifact_type,
      c.estimated_credits_standard,
      cv.version,
      COUNT(cs.id) AS step_count
    FROM crews c
    INNER JOIN crew_versions cv ON cv.crew_id = c.id AND cv.published_at IS NOT NULL
    LEFT JOIN crew_steps cs ON cs.crew_version_id = cv.id
    WHERE c.status = 'published'
  `;
  if (executableOnly) {
    sql += ' AND c.executable = 1';
  }
  sql += ' GROUP BY c.id ORDER BY c.id';

  const crews = await db.prepare(sql).all<CrewRow>();
  const summaries: CrewSummary[] = [];

  for (const crew of crews.results ?? []) {
    const stepCredits = await getCrewStepCredits(db, crew.id);
    summaries.push(mapCrew(crew, stepCredits));
  }

  return summaries;
}

async function getCrewStepCredits(db: D1Database, crewId: string): Promise<number[]> {
  const steps = await db
    .prepare(
      `SELECT
         cs.step_order,
         w.id AS worker_id,
         w.title AS worker_title,
         pp.fixed_credits_per_unit AS fixed_credits,
         pp.minimum_credits
       FROM crews c
       INNER JOIN crew_versions cv ON cv.crew_id = c.id AND cv.published_at IS NOT NULL
       INNER JOIN crew_steps cs ON cs.crew_version_id = cv.id
       INNER JOIN worker_versions wv ON wv.id = cs.worker_version_id
       INNER JOIN workers w ON w.id = wv.worker_id
       LEFT JOIN price_profiles pp ON pp.key = wv.price_profile_key
       WHERE c.id = ?
       ORDER BY cs.step_order`,
    )
    .bind(crewId)
    .all<CrewStepRow>();

  return (steps.results ?? []).map(
    (step) => step.fixed_credits ?? step.minimum_credits ?? 0,
  );
}

export async function getCrew(
  db: D1Database,
  crewId: string,
): Promise<CrewDetail | null> {
  const crew = await db
    .prepare(
      `SELECT
         c.id,
         c.title,
         c.title_en,
         c.executable,
         c.output_artifact_type,
         c.estimated_credits_standard,
         cv.version,
         COUNT(cs.id) AS step_count
       FROM crews c
       INNER JOIN crew_versions cv ON cv.crew_id = c.id AND cv.published_at IS NOT NULL
       LEFT JOIN crew_steps cs ON cs.crew_version_id = cv.id
       WHERE c.id = ? AND c.status = 'published'
       GROUP BY c.id
       LIMIT 1`,
    )
    .bind(crewId)
    .first<CrewRow>();

  if (!crew) return null;

  const stepRows = await db
    .prepare(
      `SELECT
         cs.step_order,
         w.id AS worker_id,
         w.title AS worker_title,
         pp.fixed_credits_per_unit AS fixed_credits,
         pp.minimum_credits
       FROM crews c
       INNER JOIN crew_versions cv ON cv.crew_id = c.id AND cv.published_at IS NOT NULL
       INNER JOIN crew_steps cs ON cs.crew_version_id = cv.id
       INNER JOIN worker_versions wv ON wv.id = cs.worker_version_id
       INNER JOIN workers w ON w.id = wv.worker_id
       LEFT JOIN price_profiles pp ON pp.key = wv.price_profile_key
       WHERE c.id = ?
       ORDER BY cs.step_order`,
    )
    .bind(crewId)
    .all<CrewStepRow>();

  const steps: CrewStep[] = (stepRows.results ?? []).map((step) => {
    const credits = step.fixed_credits ?? step.minimum_credits ?? 0;
    return {
      step_order: step.step_order,
      worker_id: step.worker_id,
      worker_title: step.worker_title,
      estimated_credits_min: credits,
      estimated_credits_max: credits,
    };
  });

  const stepCredits = steps.map((step) => step.estimated_credits_min ?? 0);

  return {
    ...mapCrew(crew, stepCredits),
    version: crew.version,
    steps,
  };
}
