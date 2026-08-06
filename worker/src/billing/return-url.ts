/**
 * Resolve a client-supplied return path/URL against PUBLIC_APP_URL.
 * Rejects open redirects (foreign origins, protocol-relative, non-http(s)).
 */
export function resolveSafeReturnUrl(
  input: string | null | undefined,
  appBaseUrl: string,
  fallbackPath = '/app/profile/subscription',
): string | null {
  const appBase = appBaseUrl.replace(/\/$/, '');
  let appOrigin: string;
  try {
    appOrigin = new URL(appBase).origin;
  } catch {
    return null;
  }

  const raw = input?.trim();
  if (!raw) {
    return `${appBase}${fallbackPath.startsWith('/') ? fallbackPath : `/${fallbackPath}`}`;
  }

  // Protocol-relative and dangerous schemes
  if (raw.startsWith('//') || (/^[a-z][a-z0-9+.-]*:/i.test(raw) && !/^https?:/i.test(raw))) {
    return null;
  }

  if (raw.startsWith('/')) {
    if (raw.startsWith('//')) return null;
    try {
      const resolved = new URL(raw, appOrigin);
      if (resolved.origin !== appOrigin) return null;
      return resolved.toString();
    } catch {
      return null;
    }
  }

  try {
    const resolved = new URL(raw);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return null;
    if (resolved.origin !== appOrigin) return null;
    return resolved.toString();
  } catch {
    return null;
  }
}

/** Append a query param to a same-origin relative path (before resolve). */
export function withQueryParam(pathOrUrl: string, key: string, value: string): string {
  const raw = pathOrUrl.trim();
  if (!raw || raw.startsWith('//')) return raw;
  try {
    if (raw.startsWith('/')) {
      const u = new URL(raw, 'https://btai.local');
      u.searchParams.set(key, value);
      return `${u.pathname}${u.search}${u.hash}`;
    }
    const u = new URL(raw);
    u.searchParams.set(key, value);
    return u.toString();
  } catch {
    return raw;
  }
}
