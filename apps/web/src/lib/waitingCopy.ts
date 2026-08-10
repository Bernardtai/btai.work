/**
 * Pure helper: map waitingReason → i18n key.
 * Role-forward only, never leaks model/provider/key.
 */

export type WaitingReason = 'geo' | 'capacity' | null;

/** Return the i18n dot-path for a given waiting reason. */
export function waitingReasonKey(reason: WaitingReason): string {
  if (reason === 'geo') return 'geo.unavailableSuggest';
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
