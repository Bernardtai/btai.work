import { describe, expect, it } from 'vitest';
import { resolveCrewMarketStatus, isScaffoldPreview } from './marketsCrews';

describe('resolveCrewMarketStatus', () => {
  it('marks executable + live sample as live_executable', () => {
    expect(
      resolveCrewMarketStatus({
        executable: true,
        poster: {
          kind: 'document',
          url: '/crew-samples/proposal-preview.jpg',
          is_scaffold: false,
        },
      }),
    ).toBe('live_executable');
  });

  it('marks non-executable live sample as sample_verified', () => {
    expect(
      resolveCrewMarketStatus({
        executable: false,
        samples: [{ kind: 'image', url: '/crew-samples/x.png', is_scaffold: false }],
      }),
    ).toBe('sample_verified');
  });

  it('marks scaffold-only as blocked', () => {
    expect(
      resolveCrewMarketStatus({
        executable: false,
        poster: { kind: 'video', is_scaffold: true },
      }),
    ).toBe('blocked');
    expect(isScaffoldPreview({ kind: 'video', is_scaffold: true })).toBe(true);
  });
});
