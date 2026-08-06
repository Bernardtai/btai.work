import { sanitizeCrewSamplePublicPath } from './crew-sample-url';

/**
 * Safe marketing fields for public Crew projection.
 * Never include prompts, providers, model IDs, or internal chains.
 */

export type LocaleCode = 'en' | 'zh-TW' | 'zh-CN';

export type LocalizedCopy = Partial<Record<LocaleCode, string>> & {
  en?: string;
  'zh-TW'?: string;
  'zh-CN'?: string;
};

export type SampleMediaKind = 'image' | 'video' | 'document';

export interface PublicSampleMedia {
  kind: SampleMediaKind;
  /** Static public path or CDN URL — never signed R2 secrets. */
  url?: string;
  poster_url?: string;
  /** Public static download path for the real artifact (DOCX/MP4/PNG). */
  download_url?: string;
  /** Honest caption (silent preview, no PDF reference, etc.). */
  caption?: LocalizedCopy;
  /** True when this is a rights-safe scaffold, not a live generated sample. */
  is_scaffold: boolean;
  alt?: LocalizedCopy;
}

export interface PublicCrewMarketing {
  /** Tri-locale marketing copy — never overwrite legacy string `description`. */
  description_i18n?: LocalizedCopy;
  category?: string;
  tags?: string[];
  featured_rank?: number;
  poster?: PublicSampleMedia;
  samples?: PublicSampleMedia[];
  input_label?: LocalizedCopy;
  output_label?: LocalizedCopy;
  duration_label?: LocalizedCopy;
  trial_eligible?: boolean;
  last_verified_at?: string;
  crew_version?: string;
}

const FORBIDDEN_MARKETING_KEYS =
  /base_prompt|provider_model|logical_model|runware|openrouter|seedance|seedream|bindings|internal_chain|rate_card/i;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function projectLocalized(raw: unknown): LocalizedCopy | undefined {
  if (!isPlainObject(raw)) return undefined;
  const out: LocalizedCopy = {};
  for (const key of ['en', 'zh-TW', 'zh-CN'] as const) {
    const value = raw[key];
    if (typeof value === 'string' && value.trim()) out[key] = value.trim();
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function projectSampleMedia(raw: unknown): PublicSampleMedia | undefined {
  if (!isPlainObject(raw)) return undefined;
  const kind = raw.kind;
  if (kind !== 'image' && kind !== 'video' && kind !== 'document') return undefined;
  const isScaffold = raw.is_scaffold !== false;
  const media: PublicSampleMedia = {
    kind,
    is_scaffold: isScaffold,
  };
  if (typeof raw.url === 'string' && raw.url.trim()) {
    const safe = sanitizeCrewSamplePublicPath(raw.url);
    if (safe) media.url = safe;
  }
  if (typeof raw.poster_url === 'string' && raw.poster_url.trim()) {
    const safe = sanitizeCrewSamplePublicPath(raw.poster_url);
    if (safe) media.poster_url = safe;
  }
  // Only allow public static sample downloads under /crew-samples/
  if (typeof raw.download_url === 'string' && raw.download_url.trim()) {
    const safe = sanitizeCrewSamplePublicPath(raw.download_url);
    if (safe) media.download_url = safe;
  }
  const caption = projectLocalized(raw.caption);
  if (caption) media.caption = caption;
  const alt = projectLocalized(raw.alt);
  if (alt) media.alt = alt;
  // Scaffold without URL is valid (UI draws token-based fallback).
  // Live media may keep download_url-only after unsafe url/poster_url are stripped.
  if (!media.url && !media.poster_url && !media.download_url && !isScaffold) return undefined;
  return media;
}

/**
 * Project optional marketing fields from catalog crew JSON.
 * Strips anything that looks like execution internals.
 */
export function projectCrewMarketing(
  crew: Record<string, unknown>,
): PublicCrewMarketing {
  const marketing: PublicCrewMarketing = {};

  // Keep wire field `description_i18n` (matches catalog + consumer types).
  // Never put LocalizedCopy on `description` — that crashes clients that call .trim().
  const descriptionI18n =
    projectLocalized(crew.description_i18n) ??
    (typeof crew.description === 'string' && crew.description.trim()
      ? { en: crew.description.trim() }
      : projectLocalized(crew.description));
  if (descriptionI18n) marketing.description_i18n = descriptionI18n;

  if (typeof crew.category === 'string' && crew.category.trim()) {
    marketing.category = crew.category.trim();
  }

  if (Array.isArray(crew.tags)) {
    const tags = crew.tags
      .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
      .map((t) => t.trim())
      .slice(0, 12);
    if (tags.length) marketing.tags = tags;
  }

  if (
    typeof crew.featured_rank === 'number' &&
    Number.isInteger(crew.featured_rank) &&
    crew.featured_rank >= 1
  ) {
    marketing.featured_rank = crew.featured_rank;
  }

  const poster = projectSampleMedia(crew.poster);
  if (poster) marketing.poster = poster;

  if (Array.isArray(crew.samples)) {
    const samples = crew.samples
      .map(projectSampleMedia)
      .filter((s): s is PublicSampleMedia => Boolean(s))
      .slice(0, 6);
    if (samples.length) marketing.samples = samples;
  }

  const inputLabel = projectLocalized(crew.input_label);
  if (inputLabel) marketing.input_label = inputLabel;
  const outputLabel = projectLocalized(crew.output_label);
  if (outputLabel) marketing.output_label = outputLabel;
  const durationLabel = projectLocalized(crew.duration_label);
  if (durationLabel) marketing.duration_label = durationLabel;

  if (typeof crew.trial_eligible === 'boolean') {
    marketing.trial_eligible = crew.trial_eligible;
  }
  if (typeof crew.last_verified_at === 'string' && crew.last_verified_at.trim()) {
    marketing.last_verified_at = crew.last_verified_at.trim();
  }
  if (typeof crew.crew_version === 'string' && crew.crew_version.trim()) {
    marketing.crew_version = crew.crew_version.trim();
  }

  const serialized = JSON.stringify(marketing);
  if (FORBIDDEN_MARKETING_KEYS.test(serialized)) {
    throw new Error('Crew marketing projection leaked internal fields');
  }

  return marketing;
}

/** Sort executable crews for Markets: featured_rank asc, then id. */
export function sortCrewsForMarkets<T extends { id: string; featured_rank?: number }>(
  crews: T[],
): T[] {
  return [...crews].sort((a, b) => {
    const ar = a.featured_rank ?? Number.MAX_SAFE_INTEGER;
    const br = b.featured_rank ?? Number.MAX_SAFE_INTEGER;
    if (ar !== br) return ar - br;
    return a.id.localeCompare(b.id);
  });
}
