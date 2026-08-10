/**
 * Pure helper: map waitingReason → i18n key.
 * Role-forward only, never leaks model/provider/key.
 * 'geo_denied' = role not available, show unavailableSuggest.
 * 'geo_remapped' = role was auto-remapped to equivalent, show remapAlternative.
 * 'capacity' = system busy, show capacityWaiting.
 */

export type WaitingReason = 'geo_denied' | 'geo_remapped' | 'capacity' | null;

/** Return the i18n dot-path for a given waiting reason. */
export function waitingReasonKey(reason: WaitingReason): string {
  if (reason === 'geo_denied') return 'geo.unavailableSuggest';
  if (reason === 'geo_remapped') return 'geo.remapAlternative';
  if (reason === 'capacity') return 'geo.capacityWaiting';
  return '';
}

/** Return status copy for a worker row given its waiting reason. */
export function getWaitingCopy(
  reason: WaitingReason,
  t: (key: string) => string,
): string | null {
  const key = waitingReasonKey(reason);
  return key ? t(key) : null;
}
