import type { GeoRoutingMode } from './types';

/**
 * Resolve GEO_ROUTING_MODE.
 * Default: `shadow` (safer — compute / telemetry without changing consumer paths).
 * Set `enforce` to apply filters; `off` disables geo policy entirely.
 */
export function resolveGeoRoutingMode(
  raw: string | null | undefined,
): GeoRoutingMode {
  const v = raw?.trim().toLowerCase();
  if (v === 'enforce') return 'enforce';
  if (v === 'off') return 'off';
  if (v === 'shadow') return 'shadow';
  return 'shadow';
}

export function geoRoutingApplies(mode: GeoRoutingMode): boolean {
  return mode === 'enforce';
}
