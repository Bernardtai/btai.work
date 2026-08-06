import type { Locale } from '../i18n';
import type { CrewSummary } from './api';

function legacyDescriptionAsTitle(description: CrewSummary['description']): string | undefined {
  return typeof description === 'string' && description.trim() ? description.trim() : undefined;
}

/** Prefer locale title; fall back to legacy string `description` (old title_en mapping). */
export function resolveCrewTitle(
  locale: Locale,
  crew: Pick<CrewSummary, 'title' | 'title_en' | 'description'>,
): string {
  if (locale === 'en') {
    return crew.title_en || legacyDescriptionAsTitle(crew.description) || crew.title;
  }
  return crew.title;
}

/** Markets list estimate; omit when projection has no display estimate yet. */
export function formatCrewCreditsEstimate(
  locale: Locale,
  credits: number | undefined,
  unitLabel: string,
  pendingLabel: string,
): string {
  if (typeof credits === 'number' && Number.isFinite(credits)) {
    return `~${new Intl.NumberFormat(locale).format(credits)} ${unitLabel}`;
  }
  return pendingLabel;
}
