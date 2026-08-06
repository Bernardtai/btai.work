/**
 * Defense-in-depth: same allowlist as worker crew-sample-url.ts for Markets media.
 */
const CREW_SAMPLES_PREFIX = '/crew-samples/';

export function sanitizeCrewSamplePublicPath(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const url = raw.trim();
  if (!url.startsWith(CREW_SAMPLES_PREFIX)) return undefined;
  if (url.startsWith('//') || url.includes('://')) return undefined;
  if (url.includes('..') || url.includes('\\') || url.includes('\0')) return undefined;
  if (url.includes('?') || url.includes('#') || url.includes(';')) return undefined;
  if (/[\s<>'"`]/.test(url)) return undefined;
  if (/%2e%2e|%2f|%5c|%00/i.test(url)) return undefined;
  if (!/^\/crew-samples\/[A-Za-z0-9._\-/]+$/.test(url)) return undefined;
  if (url === CREW_SAMPLES_PREFIX || url.endsWith('/')) return undefined;
  return url;
}
