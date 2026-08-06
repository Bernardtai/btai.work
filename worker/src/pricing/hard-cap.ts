/**
 * Paid-sample / Quote tech-record invariant:
 * hard_cap_usd must cover est_usd before any Reserve/live spend.
 * Historical breaches may exist in ledger — never rewrite past caps; block new lives.
 */

export class HardCapBelowEstimateError extends Error {
  readonly code = 'HARD_CAP_BELOW_ESTIMATE';
  constructor(
    readonly est_usd: number,
    readonly hard_cap_usd: number,
  ) {
    super(`HARD_CAP_BELOW_ESTIMATE: hard_cap_usd=${hard_cap_usd} < est_usd=${est_usd}`);
    this.name = 'HardCapBelowEstimateError';
  }
}

/** Throws when hard_cap cannot cover the quoted estimate (blocks reserve/live). */
export function assertHardCapCoversEstimate(estUsd: number, hardCapUsd: number): void {
  if (!Number.isFinite(estUsd) || !Number.isFinite(hardCapUsd)) {
    throw new HardCapBelowEstimateError(estUsd, hardCapUsd);
  }
  if (hardCapUsd < estUsd) {
    throw new HardCapBelowEstimateError(estUsd, hardCapUsd);
  }
}

export function hardCapCoversEstimate(estUsd: number, hardCapUsd: number): boolean {
  return Number.isFinite(estUsd) && Number.isFinite(hardCapUsd) && hardCapUsd >= estUsd;
}

export type SampleQuoteTechFields = {
  est_usd?: number | null;
  est_platform_usd?: number | null;
  hard_cap_usd: number;
};

/**
 * Write/execute-before gate for official live-sample scripts.
 * Prefer est_platform_usd when present (tech-record field name).
 */
export function assertSampleQuoteTechAllowsLive(record: SampleQuoteTechFields): void {
  const est =
    typeof record.est_platform_usd === 'number'
      ? record.est_platform_usd
      : typeof record.est_usd === 'number'
        ? record.est_usd
        : NaN;
  assertHardCapCoversEstimate(est, record.hard_cap_usd);
}

/** False when a Quote tech record must not proceed to Reserve/live. */
export function canReserveLiveSample(estUsd: number, hardCapUsd: number): boolean {
  return hardCapCoversEstimate(estUsd, hardCapUsd);
}
