/**
 * Brand Visual Draft — Launch Standard contract.
 * Markets `executable:true` only after full Official Crew Launch Standard gates.
 * Honesty: draft/concept only — never trademark clearance or legal brand approval.
 */
import { loadSeedCatalog } from './seed';

export const OFFICIAL_BRAND_VISUAL_CREW_ID = 'official.brand-visual-draft';

/** Locked key-visual size for Quote / live sample / Markets honesty. */
export const BRAND_VISUAL_KEY_SIZE = '1024x1024' as const;

/** Local converter size pack (cover crop from key visual). */
export const BRAND_VISUAL_SIZE_PACK = [
  { write_id: 'size-1080x1080.png', width: 1080, height: 1080, fit_mode: 'cover' as const },
  { write_id: 'size-1080x1920.png', width: 1080, height: 1920, fit_mode: 'cover' as const },
  { write_id: 'size-1920x1080.png', width: 1920, height: 1080, fit_mode: 'cover' as const },
] as const;

export const BRAND_VISUAL_SIZE_COUNT = BRAND_VISUAL_SIZE_PACK.length;

export const BRAND_VISUAL_CONTRACT = {
  id: OFFICIAL_BRAND_VISUAL_CREW_ID,
  primary_output: 'image_set' as const,
  face_lock_guaranteed: false as const,
  key_visual_writes: 'key-visual.png' as const,
  direction_writes: 'brand-direction.md' as const,
  size_pack: BRAND_VISUAL_SIZE_PACK,
  steps: [
    {
      step_order: 1,
      worker_id: 'writer.mid.gemini-3.5-flash-lite',
      writes_mime: 'text/markdown; charset=utf-8',
      reads: ['user_input'],
      writes: ['brand-direction.md'],
    },
    {
      step_order: 2,
      worker_id: 'graphic_designer.junior.seedream-5.0-lite',
      writes_mime: 'image/png',
      reads: ['brand-direction.md'],
      writes: ['key-visual.png'],
    },
    {
      step_order: 3,
      worker_id: 'image_converter.utility.local',
      writes_mime: 'image/png',
      reads: ['key-visual.png'],
      writes: BRAND_VISUAL_SIZE_PACK.map((s) => s.write_id),
    },
  ],
  handoff: [
    { from_step: 1, to_step: 2, mime: 'text/markdown; charset=utf-8' },
    { from_step: 2, to_step: 3, mime: 'image/png' },
  ],
  safety_ip: [
    'Output is a visual DRAFT / CONCEPT only — not a finished brand system.',
    'Must NOT claim trademark clearance, logo registration, or legal brand approval.',
    'Fictional brand briefs only (no real trademark / celebrity likeness).',
    'Images: no readable logos, watermarks, or photorealistic celebrity faces.',
    'No fake usage metrics, engagement numbers, or popularity claims.',
  ],
  blockers: [
    'Publish requires Official Crew Launch Standard gates (ADR-0011).',
    'createQuote rejects executable:false; ephemeral flip only in sample/test DB.',
    'Emergency rollback: Catalog executable:false (draft→publish).',
  ],
};

export function assertBrandVisualRuntimeReady(): void {
  const seed = loadSeedCatalog();
  for (const step of BRAND_VISUAL_CONTRACT.steps) {
    const worker = seed.workers.find((w) => w.id === step.worker_id);
    if (!worker) throw new Error(`missing worker ${step.worker_id}`);
    if (worker.runtime_ready !== true) {
      throw new Error(`${step.worker_id} not runtime_ready`);
    }
    if (worker.executable !== true) {
      throw new Error(`${step.worker_id} not executable`);
    }
  }
  const crew = seed.crews.find((c) => c.id === OFFICIAL_BRAND_VISUAL_CREW_ID);
  if (!crew) throw new Error('brand-visual crew missing from catalog');
}

export function assertBrandVisualNotPublishedYet(): void {
  const seed = loadSeedCatalog();
  const crew = seed.crews.find((c) => c.id === OFFICIAL_BRAND_VISUAL_CREW_ID);
  if (!crew) throw new Error('brand-visual crew missing from catalog');
  if (crew.executable === true) {
    throw new Error('brand-visual unexpectedly executable before publish gate');
  }
}

export function assertBrandVisualPublished(): void {
  const seed = loadSeedCatalog();
  const crew = seed.crews.find((c) => c.id === OFFICIAL_BRAND_VISUAL_CREW_ID);
  if (!crew) throw new Error('brand-visual crew missing from catalog');
  if (crew.executable !== true) {
    throw new Error('brand-visual not executable after publish gate');
  }
}
