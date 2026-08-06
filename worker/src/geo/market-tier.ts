import type { MarketTier } from './types';

/**
 * Asia-primary market countries (seed). Unknown maps here per
 * `asia_default_capability_closed` — not unrestricted, not global_only-empty.
 */
export const ASIA_PRIMARY_COUNTRIES = new Set([
  'CN',
  'HK',
  'MO',
  'TW',
  'JP',
  'KR',
  'SG',
  'MY',
  'TH',
  'VN',
  'PH',
  'ID',
  'IN',
  'BD',
  'PK',
  'LK',
  'NP',
  'MM',
  'KH',
  'LA',
  'BN',
  'MN',
]);

/**
 * Map normalized country → market tier.
 * `unknown` → `asia_primary` (Asia-default serving).
 */
export function resolveMarketTier(country: string): MarketTier {
  if (country === 'unknown') return 'asia_primary';
  if (ASIA_PRIMARY_COUNTRIES.has(country)) return 'asia_primary';
  return 'other_known';
}
