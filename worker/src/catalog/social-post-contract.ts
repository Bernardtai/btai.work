/**
 * Social Post Pack — Launch Standard contract.
 * Markets `executable:true` only after full Official Crew Launch Standard gates
 * (ADR-0011 staged publication). Emergency rollback: flip `executable:false`.
 */
import { loadSeedCatalog } from './seed';

export const OFFICIAL_SOCIAL_POST_CREW_ID = 'official.social-post-pack';

/** Square pack size locked for Quote / live sample / Markets honesty. */
export const SOCIAL_POST_IMAGE_SIZE = '1024x1024' as const;

export const SOCIAL_POST_CONTRACT = {
  id: OFFICIAL_SOCIAL_POST_CREW_ID,
  primary_output: 'image_set' as const,
  face_lock_guaranteed: false as const,
  image_cap: 3,
  image_size: SOCIAL_POST_IMAGE_SIZE,
  steps: [
    {
      step_order: 1,
      worker_id: 'writer.mid.gemini-3.5-flash-lite',
      writes_mime: 'text/markdown; charset=utf-8',
    },
    {
      step_order: 2,
      worker_id: 'graphic_designer.junior.seedream-5.0-lite',
      writes_mime: 'image/png',
    },
  ],
  handoff: [
    { from_step: 1, to_step: 2, mime: 'text/markdown; charset=utf-8' },
  ],
  /** Safety / IP — fictional brand only; no celebrity or trademark claims. */
  safety_ip: [
    'Fictional brand briefs only (no real trademark / celebrity likeness).',
    'No fake engagement metrics, ratings, or popularity claims in captions.',
    'Images: no readable logos, watermarks, or photorealistic celebrity faces.',
  ],
  blockers: [
    'Publish requires Official Crew Launch Standard gates (ADR-0011) — contract → runtime → Quote → mock E2E → live sample → quality → catalog.',
    'createQuote rejects executable:false (SOURCE_NOT_EXECUTABLE); ephemeral draft→publish flip only in isolated sample/test DB.',
    'Emergency rollback: Catalog executable:false (draft→publish).',
  ],
};

/** Workers used by Social Post must be runtime_ready + executable. */
export function assertSocialPostRuntimeReady(): void {
  const seed = loadSeedCatalog();
  for (const step of SOCIAL_POST_CONTRACT.steps) {
    const worker = seed.workers.find((w) => w.id === step.worker_id);
    if (!worker) throw new Error(`missing worker ${step.worker_id}`);
    if (worker.runtime_ready !== true) {
      throw new Error(`${step.worker_id} not runtime_ready`);
    }
    if (worker.executable !== true) {
      throw new Error(`${step.worker_id} not executable`);
    }
  }
  const crew = seed.crews.find((c) => c.id === OFFICIAL_SOCIAL_POST_CREW_ID);
  if (!crew) throw new Error('social-post crew missing from catalog');
}

/** Pre-publish: crew must stay non-executable until Launch Standard gates pass. */
export function assertSocialPostNotPublishedYet(): void {
  const seed = loadSeedCatalog();
  const crew = seed.crews.find((c) => c.id === OFFICIAL_SOCIAL_POST_CREW_ID);
  if (!crew) throw new Error('social-post crew missing from catalog');
  if (crew.executable === true) {
    throw new Error('social-post unexpectedly executable before publish gate');
  }
}

/** Post-publish: crew is Markets-visible only when seed executable:true. */
export function assertSocialPostPublished(): void {
  const seed = loadSeedCatalog();
  const crew = seed.crews.find((c) => c.id === OFFICIAL_SOCIAL_POST_CREW_ID);
  if (!crew) throw new Error('social-post crew missing from catalog');
  if (crew.executable !== true) {
    throw new Error('social-post not executable after publish gate');
  }
}
