import type { CatalogWorker } from '../catalog/document-types';
import {
  ASIA_PRIMARY_LOGICAL_MODEL_DENY,
  ASIA_PRIMARY_MODEL_ID_DENY,
} from './seed-policy';
import { capabilityClassOf } from './capability';
import type { MarketTier, WorkerGeoCandidate, WorkerGeoProfile } from './types';

const ALL_TIERS: MarketTier[] = ['asia_primary', 'other_known'];
const OTHER_KNOWN_ONLY: MarketTier[] = ['other_known'];

/** Families treated as Asia-friendly defaults for asia_primary remaps. */
const ASIA_SAFE_FAMILIES = new Set([
  'deepseek',
  'glm',
  'seedream',
  'seedance',
  'riverflow',
  'minimax',
  'qwen',
  'kimi',
  'hunyuan',
  'bytedance',
  'local',
]);

/** Capability classes that must remap to multimedia-capable workers (not text-only). */
const MULTIMEDIA_CAPABILITY_CLASSES = new Set([
  'animator',
  'graphic_designer',
  'image_editor',
  'image_converter',
  'image_extender',
  'video_generator',
  'video_processor',
  'video_enhancer',
  'video_transcriber',
  'musician',
  'voice_actor',
  '3d_generator',
  'background_remover',
  'media_transcriber',
  'audio_converter',
]);

function matchesDenySubstring(haystack: string, needles: readonly string[]): boolean {
  const lower = haystack.toLowerCase();
  return needles.some((n) => lower.includes(n.toLowerCase()));
}

function surfaceLooksFragile(worker: WorkerGeoCandidate): boolean {
  const needles = [...ASIA_PRIMARY_LOGICAL_MODEL_DENY, ...ASIA_PRIMARY_MODEL_ID_DENY];
  if (worker.logical_model_id && matchesDenySubstring(worker.logical_model_id, needles)) {
    return true;
  }
  if (worker.model_route && matchesDenySubstring(worker.model_route, needles)) {
    return true;
  }
  if (matchesDenySubstring(worker.id, needles)) {
    return true;
  }
  for (const b of worker.bindings ?? []) {
    if (matchesDenySubstring(b.provider_model_id, needles)) return true;
  }
  return false;
}

/**
 * Infer replacement / identity family from worker id or logical model.
 * Deterministic offline heuristic — not LLM.
 */
export function inferReplacementFamily(worker: WorkerGeoCandidate): string {
  const hay = `${worker.id} ${worker.logical_model_id ?? ''} ${worker.model_route ?? ''}`.toLowerCase();
  const families = [
    'gemini',
    'deepseek',
    'glm',
    'seedream',
    'seedance',
    'riverflow',
    'minimax',
    'kling',
    'flux',
    'grok',
    'lyria',
    'heygen',
    'tripo',
    'hunyuan',
    'bria',
    'kimi',
    'qwen',
    'gpt',
    'gemma',
    'nemotron',
    'ling',
    'krea',
    'kat',
    'north',
    'laguna',
    'memories',
    'bytedance',
    'auto-beta',
  ];
  for (const family of families) {
    if (hay.includes(family)) return family;
  }
  if (
    hay.includes('.utility.local') ||
    hay.includes('utility.local') ||
    !(worker.bindings && worker.bindings.length > 0)
  ) {
    return 'local';
  }
  return 'other';
}

function modalitiesSuggestMultimodal(worker: CatalogWorker | WorkerGeoCandidate): boolean {
  const w = worker as CatalogWorker;
  const inputs = w.input_modalities ?? [];
  const outputs = w.output_modalities ?? [];
  const modality = typeof w.modality === 'string' ? w.modality : '';
  const nonText = new Set(['image', 'video', 'audio', 'file', 'mesh', 'music', 'speech']);
  if (nonText.has(modality)) return true;
  if (outputs.some((m) => nonText.has(m))) return true;
  // Writer/researcher with image/video *input* counts as multimodal-capable surface.
  if (inputs.some((m) => m === 'image' || m === 'video' || m === 'audio')) return true;
  return false;
}

function preferredFamilyFor(capabilityClass: string, family: string, asiaSafe: boolean): string | null {
  // Asia-safe workers are themselves the preferred target — no further preference.
  if (asiaSafe) return null;
  if (capabilityClass === 'writer' || capabilityClass === 'researcher' || capabilityClass === 'planner') {
    return 'glm';
  }
  if (MULTIMEDIA_CAPABILITY_CLASSES.has(capabilityClass)) {
    if (capabilityClass === 'animator' || capabilityClass.startsWith('video_')) return 'seedance';
    if (capabilityClass.startsWith('graphic_') || capabilityClass.startsWith('image_')) {
      return family === 'riverflow' ? 'riverflow' : 'seedream';
    }
    // Prefer minimax when a multimedia surface needs asia remap and no Seed* family fits.
    return 'minimax';
  }
  if (capabilityClass === 'developer') return 'minimax';
  return 'deepseek';
}

/**
 * Derive a full geo profile from worker surface when catalog omits geo_profile.
 * Unknown / incomplete → asia_primary still works via allow_market_tiers.
 */
export function deriveWorkerGeoProfile(worker: WorkerGeoCandidate): WorkerGeoProfile {
  const capability_class = capabilityClassOf(worker.id);
  const fragile = surfaceLooksFragile(worker);
  const family = inferReplacementFamily(worker);
  const asia_safe =
    !fragile && (family === 'local' || ASIA_SAFE_FAMILIES.has(family));
  // Gemini seed denylist → other_known only. Other workers keep both tiers (Phase-1 seed).
  const allow_market_tiers: MarketTier[] = fragile ? [...OTHER_KNOWN_ONLY] : [...ALL_TIERS];

  const multimodal = modalitiesSuggestMultimodal(worker);
  const preferred_replacement_family = preferredFamilyFor(
    capability_class,
    family,
    asia_safe,
  );

  return {
    capability_class,
    asia_safe,
    allow_market_tiers,
    deny_countries: [],
    replacement_family: family,
    preferred_replacement_family,
    multimodal,
    source: 'derived',
  };
}

function normalizeProfile(
  raw: Partial<WorkerGeoProfile> | Record<string, unknown>,
  worker: WorkerGeoCandidate,
): WorkerGeoProfile {
  const derived = deriveWorkerGeoProfile(worker);
  const allow =
    Array.isArray(raw.allow_market_tiers) && raw.allow_market_tiers.length > 0
      ? (raw.allow_market_tiers as MarketTier[]).filter(
          (t): t is MarketTier => t === 'asia_primary' || t === 'other_known',
        )
      : derived.allow_market_tiers;
  return {
    capability_class:
      typeof raw.capability_class === 'string' && raw.capability_class.trim()
        ? raw.capability_class.trim()
        : derived.capability_class,
    asia_safe: typeof raw.asia_safe === 'boolean' ? raw.asia_safe : derived.asia_safe,
    allow_market_tiers: allow.length > 0 ? allow : derived.allow_market_tiers,
    deny_countries: Array.isArray(raw.deny_countries)
      ? (raw.deny_countries as unknown[])
          .filter((c): c is string => typeof c === 'string')
          .map((c) => c.trim().toUpperCase())
          .filter(Boolean)
      : derived.deny_countries,
    replacement_family:
      typeof raw.replacement_family === 'string' && raw.replacement_family.trim()
        ? raw.replacement_family.trim().toLowerCase()
        : derived.replacement_family,
    preferred_replacement_family:
      raw.preferred_replacement_family === null
        ? null
        : typeof raw.preferred_replacement_family === 'string'
          ? raw.preferred_replacement_family.trim().toLowerCase() || null
          : derived.preferred_replacement_family,
    multimodal: typeof raw.multimodal === 'boolean' ? raw.multimodal : derived.multimodal,
    ...(typeof raw.notes === 'string' ? { notes: raw.notes } : {}),
    source: 'catalog',
  };
}

/** Resolve explicit catalog geo_profile or derive deterministically. */
export function resolveWorkerGeoProfile(
  worker: CatalogWorker | WorkerGeoCandidate,
): WorkerGeoProfile {
  const raw = (worker as CatalogWorker).geo_profile;
  if (raw && typeof raw === 'object') {
    return normalizeProfile(raw as Partial<WorkerGeoProfile>, worker);
  }
  return deriveWorkerGeoProfile(worker);
}

/**
 * Ensure every catalog worker has an explicit geo_profile object (mutates in place).
 * Idempotent — preserves existing catalog fields, fills gaps via derive.
 */
export function ensureCatalogWorkerGeoProfiles(workers: CatalogWorker[]): {
  total: number;
  with_explicit: number;
  filled: number;
} {
  let with_explicit = 0;
  let filled = 0;
  for (const worker of workers) {
    if (worker.geo_profile && typeof worker.geo_profile === 'object') {
      with_explicit += 1;
      // Re-normalize so required fields are always present.
      worker.geo_profile = resolveWorkerGeoProfile(worker);
      continue;
    }
    worker.geo_profile = deriveWorkerGeoProfile(worker);
    filled += 1;
  }
  return { total: workers.length, with_explicit, filled };
}

export function isMultimediaCapabilityClass(capabilityClass: string): boolean {
  return MULTIMEDIA_CAPABILITY_CLASSES.has(capabilityClass);
}

export function isAsiaSafeFamily(family: string): boolean {
  return ASIA_SAFE_FAMILIES.has(family) || family === 'local';
}
