import { buildGeoPolicyContext } from './filter';
import type { GeoPolicyContext, NormalizedCountry } from './types';

type CfLike = { country?: string | null };

/**
 * Read country from Cloudflare Workers `request.cf.country`.
 * Production truth is server `cf` — not client-forged Accept-Language / locale.
 * Optional `CF-IPCountry` header is only used when `cf` is missing (local wrangler / tests).
 */
export function readCfCountry(request: Request): string | null {
  const cf = (request as Request & { cf?: CfLike }).cf;
  const fromCf = cf?.country;
  if (typeof fromCf === 'string' && fromCf.trim()) {
    return fromCf.trim();
  }
  // Dev/test fallback only — never treat locale as country.
  const header = request.headers.get('CF-IPCountry');
  if (header?.trim()) return header.trim();
  return null;
}

export function geoContextFromRequest(
  request: Request,
  modeRaw?: string | null,
): GeoPolicyContext {
  const raw = readCfCountry(request);
  const cfPresent = Boolean((request as Request & { cf?: CfLike }).cf?.country);
  return buildGeoPolicyContext({
    countryRaw: raw,
    modeRaw,
    provenance: cfPresent
      ? 'cf_request'
      : raw
        ? 'test_mock'
        : undefined,
  });
}

/** Build context from an already-mocked country string (unit tests). */
export function geoContextFromMockCountry(
  countryRaw: string | null | undefined,
  modeRaw: string | null | undefined = 'enforce',
): GeoPolicyContext {
  return buildGeoPolicyContext({
    countryRaw,
    modeRaw,
    provenance: 'test_mock',
  });
}

export function summarizeGeoTelemetry(ctx: GeoPolicyContext): {
  market_tier: NormalizedCountry['market_tier'];
  provenance: NormalizedCountry['provenance'];
  mode: GeoPolicyContext['mode'];
  /** Deliberately omit raw country from long-lived logs when unknown. */
  country_logged: string | 'redacted_unknown';
} {
  return {
    market_tier: ctx.normalized.market_tier,
    provenance: ctx.normalized.provenance,
    mode: ctx.mode,
    country_logged:
      ctx.normalized.country === 'unknown' ? 'redacted_unknown' : ctx.normalized.country,
  };
}
