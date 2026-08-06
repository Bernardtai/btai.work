/**
 * Same-origin allowlist for Markets marketing media URLs.
 * Only plain absolute paths under /crew-samples/ — no scheme-relative, .., query, hash, or external.
 */

const CREW_SAMPLES_PREFIX = '/crew-samples/';

/** Returns a safe /crew-samples/… path or undefined if the input must be dropped. */
export function sanitizeCrewSamplePublicPath(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const url = raw.trim();
  if (!url.startsWith(CREW_SAMPLES_PREFIX)) return undefined;
  // Block scheme-relative (//evil), traversal, query/hash injection, backslash tricks.
  if (url.startsWith('//') || url.includes('://')) return undefined;
  if (url.includes('..') || url.includes('\\') || url.includes('\0')) return undefined;
  if (url.includes('?') || url.includes('#') || url.includes(';')) return undefined;
  if (/[\s<>'"`]/.test(url)) return undefined;
  // Percent-encoded traversal / separators
  if (/%2e%2e|%2f|%5c|%00/i.test(url)) return undefined;
  // Only allow simple path characters after the prefix.
  if (!/^\/crew-samples\/[A-Za-z0-9._\-/]+$/.test(url)) return undefined;
  // No empty segment after prefix
  if (url === CREW_SAMPLES_PREFIX || url.endsWith('/')) return undefined;
  return url;
}
