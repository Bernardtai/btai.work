import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  assertHardCapCoversEstimate,
  assertSampleQuoteTechAllowsLive,
  canReserveLiveSample,
  HardCapBelowEstimateError,
} from './hard-cap';

const root = join(import.meta.dirname, '../../..');

describe('hard_cap >= est invariant', () => {
  it('allows hard_cap >= est', () => {
    expect(() => assertHardCapCoversEstimate(0.0541, 0.12)).not.toThrow();
    expect(canReserveLiveSample(0.0541, 0.12)).toBe(true);
  });

  it('blocks wallpaper historical breach (0.35 < 0.448) from reserve/live', () => {
    expect(() => assertHardCapCoversEstimate(0.448, 0.35)).toThrow(HardCapBelowEstimateError);
    expect(canReserveLiveSample(0.448, 0.35)).toBe(false);
    expect(() =>
      assertSampleQuoteTechAllowsLive({ est_platform_usd: 0.448, hard_cap_usd: 0.35 }),
    ).toThrow(/HARD_CAP_BELOW_ESTIMATE/);
  });

  it('allows current wallpaper quote-tech-record when hard_cap covers est', () => {
    const raw = JSON.parse(
      readFileSync(
        join(root, 'design/official-crews/mobile-wallpaper-outpaint/quote-tech-record.json'),
        'utf8',
      ),
    ) as {
      est_platform_usd: number;
      hard_cap_usd: number;
    };
    expect(raw.est_platform_usd).toBe(0.448);
    expect(raw.hard_cap_usd).toBeGreaterThanOrEqual(raw.est_platform_usd);
    expect(canReserveLiveSample(raw.est_platform_usd, raw.hard_cap_usd)).toBe(true);
    expect(() => assertSampleQuoteTechAllowsLive(raw)).not.toThrow();
  });

  it('still blocks historical 0.35 < 0.448 breach shape (not rewritten as allowed)', () => {
    const historical = { est_platform_usd: 0.448, hard_cap_usd: 0.35 };
    expect(canReserveLiveSample(historical.est_platform_usd, historical.hard_cap_usd)).toBe(false);
    expect(() => assertSampleQuoteTechAllowsLive(historical)).toThrow(HardCapBelowEstimateError);
  });
});
