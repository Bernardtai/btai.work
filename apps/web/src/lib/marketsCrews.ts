import type { Locale } from '../i18n';
import type { CrewSummary } from './api';

export type LocalizedCopy = {
  en?: string;
  'zh-TW'?: string;
  'zh-CN'?: string;
};

export type CrewSampleMedia = {
  kind: 'image' | 'video' | 'document';
  url?: string;
  poster_url?: string;
  /** Public static path for downloadable artifact (DOCX/MP4/PNG) — never signed secrets. */
  download_url?: string;
  /** Honest sample note (e.g. silent preview / no PDF reference). */
  caption?: LocalizedCopy;
  is_scaffold?: boolean;
  alt?: LocalizedCopy;
};

/** Consumer-safe marketing fields (may arrive from bootstrap projection). */
export type MarketsCrew = CrewSummary & {
  official?: boolean;
  description_i18n?: LocalizedCopy;
  category?: string;
  tags?: string[];
  featured_rank?: number;
  poster?: CrewSampleMedia;
  samples?: CrewSampleMedia[];
  input_label?: LocalizedCopy;
  output_label?: LocalizedCopy;
  duration_label?: LocalizedCopy;
  trial_eligible?: boolean;
  last_verified_at?: string;
  crew_version?: string;
};

export const OFFICIAL_MARKETS_CREW_ORDER = [
  'official.structured-pdf-studio',
  'official.idea-to-video-concept',
  'official.social-post-pack',
  'official.qa-polished-brief-pack',
  'official.brand-visual-draft',
  'official.photo-restyle-size-pack',
  'official.mobile-wallpaper-outpaint',
  'official.structured-illustrated-pdf',
  'official.research-brief',
  'official.document-intelligence',
  'official.short-video-mux',
  'official.snow-scene-short',
] as const;

export function pickLocalized(
  locale: Locale,
  copy: LocalizedCopy | undefined,
  fallback = '',
): string {
  if (!copy) return fallback;
  if (locale === 'en') return copy.en || copy['zh-TW'] || copy['zh-CN'] || fallback;
  if (locale === 'zh-CN') return copy['zh-CN'] || copy['zh-TW'] || copy.en || fallback;
  return copy['zh-TW'] || copy['zh-CN'] || copy.en || fallback;
}

export function sortMarketsCrews<T extends { id: string; featured_rank?: number }>(
  crews: T[],
): T[] {
  const rank = new Map<string, number>(
    OFFICIAL_MARKETS_CREW_ORDER.map((id, index) => [id, index + 1]),
  );
  return [...crews].sort((a, b) => {
    const ar = a.featured_rank ?? rank.get(a.id) ?? Number.MAX_SAFE_INTEGER;
    const br = b.featured_rank ?? rank.get(b.id) ?? Number.MAX_SAFE_INTEGER;
    if (ar !== br) return ar - br;
    return a.id.localeCompare(b.id);
  });
}

/** Markets shows only executable official crews — never research coming-soon stubs. */
export function filterExecutableOfficialCrews(crews: MarketsCrew[]): MarketsCrew[] {
  return sortMarketsCrews(
    crews.filter(
      (crew) =>
        crew.executable === true &&
        (crew.official === true || crew.id.startsWith('official.')),
    ),
  );
}

function asLocalizedCopy(value: unknown): LocalizedCopy | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  const out: LocalizedCopy = {};
  for (const key of ['en', 'zh-TW', 'zh-CN'] as const) {
    const part = record[key];
    if (typeof part === 'string' && part.trim()) out[key] = part.trim();
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function coerceDescriptionFallback(fallback: unknown): string {
  if (typeof fallback === 'string') return fallback;
  const localized = asLocalizedCopy(fallback);
  return localized?.en || localized?.['zh-TW'] || localized?.['zh-CN'] || '';
}

/**
 * Resolve marketing description. Accepts:
 * - `description_i18n` (canonical wire field)
 * - string `description` (legacy)
 * - LocalizedCopy mistakenly placed on `description` (defensive)
 */
export function resolveCrewDescription(
  locale: Locale,
  crew: MarketsCrew,
  fallback: string = '',
): string {
  const fromI18n = pickLocalized(locale, crew.description_i18n);
  if (fromI18n) return fromI18n;

  const fromDescriptionObject = pickLocalized(locale, asLocalizedCopy(crew.description));
  if (fromDescriptionObject) return fromDescriptionObject;

  if (typeof crew.description === 'string' && crew.description.trim()) {
    return crew.description.trim();
  }

  return coerceDescriptionFallback(fallback);
}

export function formatIoLabel(
  locale: Locale,
  crew: MarketsCrew,
  arrow: string,
): string | null {
  const input = pickLocalized(locale, crew.input_label);
  const output = pickLocalized(locale, crew.output_label);
  if (!input || !output) return null;
  return `${input} ${arrow} ${output}`;
}

export function isScaffoldPreview(media: CrewSampleMedia | undefined): boolean {
  if (!media) return true;
  if (media.is_scaffold !== false) return true;
  return !media.url && !media.poster_url;
}

/** Consumer-facing publish readiness for Markets cards (no provider leak). */
export type CrewMarketStatus = 'live_executable' | 'sample_verified' | 'blocked';

export function resolveCrewMarketStatus(crew: {
  executable?: boolean;
  poster?: CrewSampleMedia;
  samples?: CrewSampleMedia[];
}): CrewMarketStatus {
  if (crew.executable === true) {
    const media = [crew.poster, ...(crew.samples ?? [])].filter(Boolean) as CrewSampleMedia[];
    const hasLive = media.some((m) => !isScaffoldPreview(m));
    return hasLive ? 'live_executable' : 'blocked';
  }
  const media = [crew.poster, ...(crew.samples ?? [])].filter(Boolean) as CrewSampleMedia[];
  if (media.some((m) => !isScaffoldPreview(m))) return 'sample_verified';
  return 'blocked';
}

export function sampleArtifactKindLabel(
  locale: Locale,
  kind: CrewSampleMedia['kind'] | undefined,
): string {
  if (kind === 'video') return locale === 'en' ? 'Video' : locale === 'zh-CN' ? '视频' : '影片';
  if (kind === 'document') return locale === 'en' ? 'Document' : locale === 'zh-CN' ? '文档' : '文件';
  if (kind === 'image') return locale === 'en' ? 'Image' : locale === 'zh-CN' ? '图片' : '圖片';
  return locale === 'en' ? 'Sample' : locale === 'zh-CN' ? '示例' : '範例';
}
