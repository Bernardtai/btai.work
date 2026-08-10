/**
 * P0-E: Map DEPENDENCY_UNHEALTHY (and similar) to localized, role-forward copy.
 * Prefer i18n when available; fall back to a safe default.
 */

import { t, type Locale } from '../i18n';

/** Error codes that should use the localized dependency-unavailable copy. */
const DEPENDENCY_UNHEALTHY_CODES = new Set(['DEPENDENCY_UNHEALTHY']);

/**
 * Return localized user-facing copy when the error code matches a known
 * dependency-unavailable pattern. Returns null when the code does not match
 * (caller should use the original message or another mapping).
 */
export function mapDependencyUnavailableError(
  locale: Locale,
  errorCode?: string | null,
): string | null {
  const code = (errorCode ?? '').toUpperCase();
  if (!DEPENDENCY_UNHEALTHY_CODES.has(code)) return null;
  return t(locale, 'quote.dependencyUnavailable');
}
