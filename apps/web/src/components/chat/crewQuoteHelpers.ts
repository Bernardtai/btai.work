/**
 * Crew-card quote preview helpers (Quote only — never Reserve/Task).
 */

export type CrewQuoteStatus = 'idle' | 'loading' | 'ready' | 'error';

export type CrewQuoteState = {
  status: CrewQuoteStatus;
  quoteId: string | null;
  estimatedCredits: number | null;
  maxReservedCredits: number | null;
  expiresAt: string | null;
  error: string | null;
  geoRemapNotice?: Array<{ original_worker_ref: string; remapped_worker_ref: string; capability_class?: string }> | null;
};

export function emptyCrewQuoteState(): CrewQuoteState {
  return {
    status: 'idle',
    quoteId: null,
    estimatedCredits: null,
    maxReservedCredits: null,
    expiresAt: null,
    error: null,
  };
}

export function isQuoteExpired(expiresAt: string | null | undefined, now = Date.now()): boolean {
  if (!expiresAt) return false; // unknown expiry — reuse until Start rejects / force refresh
  const ts = Date.parse(expiresAt);
  if (Number.isNaN(ts)) return true;
  return ts <= now;
}

/** Reuse Start quote when active and not expired; otherwise refresh. */
export function shouldRefreshCrewQuote(
  state: CrewQuoteState,
  now = Date.now(),
): boolean {
  if (state.status === 'loading') return false;
  if (state.status !== 'ready' || !state.quoteId) return true;
  return isQuoteExpired(state.expiresAt, now);
}

export function formatEstimatedCreditsLabel(
  estimated: number,
  template: string,
): string {
  return template.replace('{n}', estimated.toLocaleString());
}

export function crewQuoteCacheKey(sessionId: string | undefined, crewId: string): string {
  return `${sessionId ?? 'local'}:${crewId}`;
}

/** Module cache — StrictMode remount / reload within TTL reuses one Quote. */
const quotePreviewCache = new Map<string, CrewQuoteState>();
const quotePreviewInflight = new Map<string, Promise<CrewQuoteState>>();

export function peekCachedCrewQuote(cacheKey: string): CrewQuoteState | null {
  const cached = quotePreviewCache.get(cacheKey);
  if (!cached) return null;
  if (cached.status === 'ready' && !isQuoteExpired(cached.expiresAt)) return cached;
  if (cached.status === 'ready' && isQuoteExpired(cached.expiresAt)) {
    quotePreviewCache.delete(cacheKey);
    return null;
  }
  return cached.status === 'error' ? cached : null;
}

export function clearCrewQuoteCache(cacheKey?: string): void {
  if (cacheKey) {
    quotePreviewCache.delete(cacheKey);
    quotePreviewInflight.delete(cacheKey);
    return;
  }
  quotePreviewCache.clear();
  quotePreviewInflight.clear();
}

export async function loadCrewQuotePreview(options: {
  cacheKey: string;
  force?: boolean;
  create: () => Promise<{
    id: string;
    estimated_credits: number;
    max_reserved_credits: number;
    expires_at: string;
  }>;
}): Promise<CrewQuoteState> {
  const { cacheKey, force = false, create } = options;
  if (!force) {
    const cached = peekCachedCrewQuote(cacheKey);
    if (cached?.status === 'ready') return cached;
    const inflight = quotePreviewInflight.get(cacheKey);
    if (inflight) return inflight;
  } else {
    quotePreviewInflight.delete(cacheKey);
  }

  const pending = (async (): Promise<CrewQuoteState> => {
    try {
      const quote = await create();
      const next: CrewQuoteState = {
        status: 'ready',
        quoteId: quote.id,
        estimatedCredits: quote.estimated_credits,
        maxReservedCredits: quote.max_reserved_credits,
        expiresAt: quote.expires_at,
        error: null,
        geoRemapNotice: (quote as Record<string, unknown>).geo_remap_notice as CrewQuoteState['geoRemapNotice'] ?? null,
      };
      quotePreviewCache.set(cacheKey, next);
      return next;
    } catch (err) {
      const next: CrewQuoteState = {
        status: 'error',
        quoteId: null,
        estimatedCredits: null,
        maxReservedCredits: null,
        expiresAt: null,
        error: err instanceof Error ? err.message : 'QUOTE_FAILED',
        geoRemapNotice: null,
      };
      quotePreviewCache.set(cacheKey, next);
      return next;
    } finally {
      quotePreviewInflight.delete(cacheKey);
    }
  })();

  quotePreviewInflight.set(cacheKey, pending);
  return pending;
}
