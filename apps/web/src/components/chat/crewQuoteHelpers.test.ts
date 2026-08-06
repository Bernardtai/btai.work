import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearCrewQuoteCache,
  emptyCrewQuoteState,
  formatEstimatedCreditsLabel,
  isQuoteExpired,
  loadCrewQuotePreview,
  peekCachedCrewQuote,
  shouldRefreshCrewQuote,
} from './crewQuoteHelpers';

describe('crewQuoteHelpers', () => {
  beforeEach(() => {
    clearCrewQuoteCache();
  });

  it('treats missing expiry as reusable; invalid as expired', () => {
    expect(isQuoteExpired(null)).toBe(false);
    expect(isQuoteExpired('not-a-date')).toBe(true);
  });

  it('detects future vs past expiry', () => {
    const now = Date.parse('2026-08-01T12:00:00.000Z');
    expect(isQuoteExpired('2026-08-01T12:10:00.000Z', now)).toBe(false);
    expect(isQuoteExpired('2026-08-01T11:59:00.000Z', now)).toBe(true);
  });

  it('refreshes when not ready or expired; skips while loading', () => {
    expect(shouldRefreshCrewQuote(emptyCrewQuoteState())).toBe(true);
    expect(
      shouldRefreshCrewQuote({
        ...emptyCrewQuoteState(),
        status: 'loading',
      }),
    ).toBe(false);
    expect(
      shouldRefreshCrewQuote({
        status: 'ready',
        quoteId: 'q1',
        estimatedCredits: 0,
        maxReservedCredits: 0,
        expiresAt: '2099-01-01T00:00:00.000Z',
        error: null,
      }),
    ).toBe(false);
    expect(
      shouldRefreshCrewQuote({
        status: 'ready',
        quoteId: 'q1',
        estimatedCredits: 3333,
        maxReservedCredits: 3333,
        expiresAt: '2000-01-01T00:00:00.000Z',
        error: null,
      }),
    ).toBe(true);
  });

  it('formats 0 Credits as estimated label', () => {
    expect(formatEstimatedCreditsLabel(0, '預估 {n} Credits')).toBe('預估 0 Credits');
    expect(formatEstimatedCreditsLabel(3333, 'Est. {n} Credits')).toBe(
      'Est. 3,333 Credits',
    );
  });

  it('dedupes concurrent quote loads for the same cache key', async () => {
    let calls = 0;
    const create = async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 20));
      return {
        id: 'quote-1',
        estimated_credits: 0,
        max_reserved_credits: 0,
        expires_at: '2099-01-01T00:00:00.000Z',
      };
    };
    const [a, b] = await Promise.all([
      loadCrewQuotePreview({ cacheKey: 's:crew', create }),
      loadCrewQuotePreview({ cacheKey: 's:crew', create }),
    ]);
    expect(calls).toBe(1);
    expect(a.quoteId).toBe('quote-1');
    expect(b.quoteId).toBe('quote-1');
    expect(peekCachedCrewQuote('s:crew')?.estimatedCredits).toBe(0);
  });
});
