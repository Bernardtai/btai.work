/**
 * Mobile Wallpaper + Outpaint Set — Launch Standard contract.
 * Seedream T2I (pixel-band valid) → local downscale to square base →
 * real FLUX outpaint to phone aspect → converter size pack AFTER outpaint
 * (never stretch/crop pretending to outpaint).
 */
import { loadSeedCatalog } from './seed';

export const OFFICIAL_WALLPAPER_OUTPAINT_CREW_ID = 'official.mobile-wallpaper-outpaint';

/**
 * Seedream T2I request size (must be ≥ SEEDREAM_PIXEL_MIN ≈ 3.6M).
 * 1024² is rejected by Runware; do not send it as imageSize.
 */
export const WALLPAPER_T2I_SIZE = { width: 2048, height: 2048 } as const;

/**
 * Outpaint source after local downscale from Seedream.
 * Must be strictly smaller than phone target so FLUX extents are positive.
 */
export const WALLPAPER_BASE_SIZE = { width: 1024, height: 1024 } as const;

/** Primary phone wallpaper via generative outpaint (within FLUX 2048 max side). */
export const WALLPAPER_OUTPAINT_TARGET = {
  write_id: 'outpaint.png',
  width: 1080,
  height: 1920,
} as const;

/** Downscale / cover size pack from outpaint (local converter — not fake outpaint). */
export const WALLPAPER_SIZE_PACK = [
  { write_id: 'size-1080x1920.png', width: 1080, height: 1920, fit_mode: 'cover' as const },
  { write_id: 'size-720x1280.png', width: 720, height: 1280, fit_mode: 'cover' as const },
] as const;

export const WALLPAPER_SIZE_COUNT = WALLPAPER_SIZE_PACK.length;

export const WALLPAPER_OUTPAINT_CONTRACT = {
  id: OFFICIAL_WALLPAPER_OUTPAINT_CREW_ID,
  primary_output: 'image_set' as const,
  face_lock_guaranteed: false as const,
  wallpaper_writes: 'wallpaper.png' as const,
  outpaint_target: WALLPAPER_OUTPAINT_TARGET,
  size_pack: WALLPAPER_SIZE_PACK,
  steps: [
    {
      step_order: 1,
      worker_id: 'graphic_designer.junior.seedream-5.0-lite',
      writes_mime: 'image/png',
      reads: ['user_input'],
      writes: ['wallpaper.png'],
    },
    {
      step_order: 2,
      worker_id: 'image_extender.utility.runware',
      writes_mime: 'image/png',
      reads: ['wallpaper.png'],
      writes: ['outpaint.png'],
    },
    {
      step_order: 3,
      worker_id: 'image_converter.utility.local',
      writes_mime: 'image/png',
      reads: ['outpaint.png'],
      writes: WALLPAPER_SIZE_PACK.map((s) => s.write_id),
    },
  ],
  handoff: [
    { from_step: 1, to_step: 2, mime: 'image/png' },
    { from_step: 2, to_step: 3, mime: 'image/png' },
  ],
  safety_ip: [
    'Fictional themes only — no celebrity likeness, no brand logos, no trademark art.',
    'No face-lock / identity guarantee.',
    'Outpaint must be generative canvas extend (FLUX), never stretch/crop pretending to outpaint.',
    'Size pack after outpaint may fit/crop honestly for phone variants.',
  ],
  blockers: [
    'Publish requires Official Crew Launch Standard gates (ADR-0011).',
    'createQuote rejects executable:false; ephemeral flip only in sample/test DB.',
    'Emergency rollback: Catalog executable:false.',
  ],
};

export function assertWallpaperOutpaintRuntimeReady(): void {
  const seed = loadSeedCatalog();
  for (const step of WALLPAPER_OUTPAINT_CONTRACT.steps) {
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
  const crew = seed.crews.find((c) => c.id === OFFICIAL_WALLPAPER_OUTPAINT_CREW_ID);
  if (!crew) throw new Error('wallpaper-outpaint crew missing from catalog');
  if (!crew.steps || crew.steps.length < 3) {
    throw new Error('wallpaper-outpaint must include designer + extender + converter');
  }
}

export function assertWallpaperOutpaintNotPublishedYet(): void {
  const seed = loadSeedCatalog();
  const crew = seed.crews.find((c) => c.id === OFFICIAL_WALLPAPER_OUTPAINT_CREW_ID);
  if (!crew) throw new Error('wallpaper-outpaint crew missing from catalog');
  if (crew.executable === true) {
    throw new Error('wallpaper-outpaint unexpectedly executable before publish gate');
  }
}

export function assertWallpaperOutpaintPublished(): void {
  const seed = loadSeedCatalog();
  const crew = seed.crews.find((c) => c.id === OFFICIAL_WALLPAPER_OUTPAINT_CREW_ID);
  if (!crew) throw new Error('wallpaper-outpaint crew missing from catalog');
  if (crew.executable !== true) {
    throw new Error('wallpaper-outpaint not executable after publish gate');
  }
}
