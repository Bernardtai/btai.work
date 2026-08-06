/**
 * Photo Restyle → Size Pack — Launch Standard contract.
 * Markets executable only after full Official Crew Launch Standard gates (ADR-0011).
 */
import { loadSeedCatalog } from './seed';

export const OFFICIAL_PHOTO_RESTYLE_CREW_ID = 'official.photo-restyle-size-pack';

/** Locked size pack for Quote / live sample / Markets honesty. */
export const PHOTO_RESTYLE_SIZE_PACK = [
  { write_id: 'size-1080x1080.png', width: 1080, height: 1080, fit_mode: 'cover' as const },
  { write_id: 'size-1080x1350.png', width: 1080, height: 1350, fit_mode: 'cover' as const },
  { write_id: 'size-1920x1080.png', width: 1920, height: 1080, fit_mode: 'cover' as const },
] as const;

export const PHOTO_RESTYLE_SIZE_COUNT = PHOTO_RESTYLE_SIZE_PACK.length;

export const PHOTO_RESTYLE_CONTRACT = {
  id: OFFICIAL_PHOTO_RESTYLE_CREW_ID,
  primary_output: 'image_set' as const,
  face_lock_guaranteed: false as const,
  restyle_writes: 'restyle.png' as const,
  size_pack: PHOTO_RESTYLE_SIZE_PACK,
  steps: [
    {
      step_order: 1,
      worker_id: 'image_editor.mid.riverflow-2.0-fast',
      writes_mime: 'image/png',
      reads: ['user_photo'],
      writes: ['restyle.png'],
    },
    {
      step_order: 2,
      worker_id: 'image_converter.utility.local',
      writes_mime: 'image/png',
      reads: ['restyle.png'],
      writes: PHOTO_RESTYLE_SIZE_PACK.map((s) => s.write_id),
    },
  ],
  handoff: [{ from_step: 1, to_step: 2, mime: 'image/png' }],
  safety_ip: [
    'Source photo rights required (user upload or owned sample).',
    'No face-lock / identity guarantee — restyle may alter likeness.',
    'No trademark art styles (e.g. named studio IP); describe generic aesthetics only.',
    'No celebrity likeness prompts.',
  ],
  blockers: [
    'Publish requires Official Crew Launch Standard gates (ADR-0011).',
    'createQuote rejects executable:false; ephemeral flip only in sample/test DB.',
    'Emergency rollback: Catalog executable:false.',
  ],
};

export function assertPhotoRestyleRuntimeReady(): void {
  const seed = loadSeedCatalog();
  for (const step of PHOTO_RESTYLE_CONTRACT.steps) {
    const worker = seed.workers.find((w) => w.id === step.worker_id);
    if (!worker) throw new Error(`missing worker ${step.worker_id}`);
    if (worker.runtime_ready !== true) {
      throw new Error(`${step.worker_id} not runtime_ready`);
    }
    if (worker.executable !== true) {
      throw new Error(`${step.worker_id} not executable`);
    }
    if (worker.status === 'draft' || worker.status === 'disabled' || worker.enabled === false) {
      throw new Error(`${step.worker_id} not active/published`);
    }
  }
  const crew = seed.crews.find((c) => c.id === OFFICIAL_PHOTO_RESTYLE_CREW_ID);
  if (!crew) throw new Error('photo-restyle crew missing from catalog');
}

export function assertPhotoRestyleNotPublishedYet(): void {
  const seed = loadSeedCatalog();
  const crew = seed.crews.find((c) => c.id === OFFICIAL_PHOTO_RESTYLE_CREW_ID);
  if (!crew) throw new Error('photo-restyle crew missing from catalog');
  if (crew.executable === true) {
    throw new Error('photo-restyle unexpectedly executable before publish gate');
  }
}

export function assertPhotoRestylePublished(): void {
  const seed = loadSeedCatalog();
  const crew = seed.crews.find((c) => c.id === OFFICIAL_PHOTO_RESTYLE_CREW_ID);
  if (!crew) throw new Error('photo-restyle crew missing from catalog');
  if (crew.executable !== true) {
    throw new Error('photo-restyle not executable after publish gate');
  }
}
