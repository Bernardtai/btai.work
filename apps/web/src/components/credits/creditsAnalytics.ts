import type { LedgerEntry } from '../../lib/api';

export type CreditsRangeDays = 7 | 30;

export type DailySpendPoint = {
  /** Local calendar day key YYYY-MM-DD */
  day: string;
  spent: number;
};

export function isCaptureSpend(entry: LedgerEntry): boolean {
  return entry.entry_type === 'capture' && entry.amount_credits < 0;
}

export function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function dayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function rangeStartDate(days: CreditsRangeDays, now = new Date()): Date {
  const start = startOfLocalDay(now);
  start.setDate(start.getDate() - (days - 1));
  return start;
}

export function isWithinRange(iso: string, days: CreditsRangeDays, now = new Date()): boolean {
  const created = new Date(iso);
  return created >= rangeStartDate(days, now) && created <= now;
}

export function sumSpentInRange(
  entries: LedgerEntry[],
  days: CreditsRangeDays,
  now = new Date(),
): number {
  return entries
    .filter((entry) => isCaptureSpend(entry) && isWithinRange(entry.created_at, days, now))
    .reduce((sum, entry) => sum + Math.abs(entry.amount_credits), 0);
}

export function sumTopUpsInRange(
  entries: LedgerEntry[],
  days: CreditsRangeDays,
  now = new Date(),
): number {
  return entries
    .filter(
      (entry) =>
        (entry.entry_type === 'topup' || entry.entry_type === 'trial_grant') &&
        entry.amount_credits > 0 &&
        isWithinRange(entry.created_at, days, now),
    )
    .reduce((sum, entry) => sum + entry.amount_credits, 0);
}

/** Build a continuous daily series for the selected range (zeros for empty days). */
export function buildDailySpendSeries(
  entries: LedgerEntry[],
  days: CreditsRangeDays,
  now = new Date(),
): DailySpendPoint[] {
  const start = rangeStartDate(days, now);
  const totals = new Map<string, number>();

  for (const entry of entries) {
    if (!isCaptureSpend(entry) || !isWithinRange(entry.created_at, days, now)) continue;
    const key = dayKey(new Date(entry.created_at));
    totals.set(key, (totals.get(key) ?? 0) + Math.abs(entry.amount_credits));
  }

  const series: DailySpendPoint[] = [];
  for (let i = 0; i < days; i += 1) {
    const date = new Date(start);
    date.setDate(start.getDate() + i);
    const key = dayKey(date);
    series.push({ day: key, spent: totals.get(key) ?? 0 });
  }
  return series;
}

export async function fetchLedgerForRange(
  getLedger: (cursor?: string) => Promise<{ entries: LedgerEntry[]; next_cursor: string | null }>,
  days: CreditsRangeDays,
  options?: { maxPages?: number; now?: Date },
): Promise<{ entries: LedgerEntry[]; truncated: boolean }> {
  const maxPages = options?.maxPages ?? 5;
  const now = options?.now ?? new Date();
  const start = rangeStartDate(days, now);
  const collected: LedgerEntry[] = [];
  let cursor: string | undefined;
  let truncated = false;

  for (let page = 0; page < maxPages; page += 1) {
    const result = await getLedger(cursor);
    collected.push(...result.entries);

    const oldest = result.entries.at(-1);
    if (!oldest) break;
    if (new Date(oldest.created_at) < start) break;
    if (!result.next_cursor) break;
    if (page === maxPages - 1) {
      truncated = true;
      break;
    }
    cursor = result.next_cursor;
  }

  return { entries: collected, truncated };
}
