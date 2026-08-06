import type { CountryProvenance, MarketTier, NormalizedCountry } from './types';
import { resolveMarketTier } from './market-tier';

const ISO_ALPHA2 = /^[A-Z]{2}$/;

/**
 * Normalize server country signal for eligibility.
 * Authority: `request.cf.country` (tests may pass a mock string).
 * NEVER use Accept-Language / locale as eligibility.
 */
export function normalizeCountry(
  raw: string | null | undefined,
  opts?: { provenance?: CountryProvenance },
): NormalizedCountry {
  const trimmed = typeof raw === 'string' ? raw.trim().toUpperCase() : '';

  if (!trimmed) {
    const country = 'unknown';
    return {
      country,
      provenance: opts?.provenance ?? 'unknown_missing',
      market_tier: resolveMarketTier(country),
    };
  }

  if (trimmed === 'XX' || trimmed === 'T1') {
    // Cloudflare uses XX for unknown; T1 for Tor exit (treat as untrusted).
    const country = 'unknown';
    return {
      country,
      provenance: opts?.provenance ?? 'unknown_xx',
      market_tier: resolveMarketTier(country),
    };
  }

  if (!ISO_ALPHA2.test(trimmed)) {
    const country = 'unknown';
    return {
      country,
      provenance: opts?.provenance ?? 'unknown_invalid',
      market_tier: resolveMarketTier(country),
    };
  }

  return {
    country: trimmed,
    provenance: opts?.provenance ?? 'cf_request',
    market_tier: resolveMarketTier(trimmed),
  };
}

export function marketTierOf(normalized: NormalizedCountry): MarketTier {
  return normalized.market_tier;
}
