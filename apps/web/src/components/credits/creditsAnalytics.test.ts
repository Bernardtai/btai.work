import { describe, expect, it } from 'vitest';
import {
  buildDailySpendSeries,
  isCaptureSpend,
  sumSpentInRange,
  sumTopUpsInRange,
} from './creditsAnalytics';
import type { LedgerEntry } from '../../lib/api';

function entry(partial: Partial<LedgerEntry> & Pick<LedgerEntry, 'id' | 'entry_type' | 'amount_credits' | 'created_at'>): LedgerEntry {
  return {
    balance_after_credits: 0,
    ...partial,
  };
}

describe('creditsAnalytics', () => {
  const now = new Date('2026-08-03T12:00:00');

  it('treats negative capture as spend', () => {
    expect(isCaptureSpend(entry({ id: '1', entry_type: 'capture', amount_credits: -100, created_at: now.toISOString() }))).toBe(true);
    expect(isCaptureSpend(entry({ id: '2', entry_type: 'reserve', amount_credits: -100, created_at: now.toISOString() }))).toBe(false);
    expect(isCaptureSpend(entry({ id: '3', entry_type: 'capture', amount_credits: 100, created_at: now.toISOString() }))).toBe(false);
  });

  it('sums spent and top-ups inside range', () => {
    const entries = [
      entry({ id: 'a', entry_type: 'capture', amount_credits: -500, created_at: '2026-08-02T10:00:00', crew_title: 'Snow' }),
      entry({ id: 'b', entry_type: 'capture', amount_credits: -200, created_at: '2026-07-01T10:00:00' }),
      entry({ id: 'c', entry_type: 'topup', amount_credits: 1000, created_at: '2026-08-01T10:00:00' }),
      entry({ id: 'd', entry_type: 'reserve', amount_credits: -900, created_at: '2026-08-02T11:00:00' }),
    ];

    expect(sumSpentInRange(entries, 7, now)).toBe(500);
    expect(sumTopUpsInRange(entries, 7, now)).toBe(1000);
  });

  it('builds continuous daily series with zeros', () => {
    const entries = [
      entry({ id: 'a', entry_type: 'capture', amount_credits: -100, created_at: '2026-08-03T01:00:00' }),
      entry({ id: 'b', entry_type: 'capture', amount_credits: -50, created_at: '2026-08-03T08:00:00' }),
    ];
    const series = buildDailySpendSeries(entries, 7, now);
    expect(series).toHaveLength(7);
    expect(series[0]?.day).toBe('2026-07-28');
    expect(series[6]).toEqual({ day: '2026-08-03', spent: 150 });
    expect(series.slice(0, 6).every((point) => point.spent === 0)).toBe(true);
  });
});
