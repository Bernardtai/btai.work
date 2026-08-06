import { describe, expect, it } from 'vitest';
import {
  assertHardDependencyQuoteable,
  OPTIONAL_MUX_CREW_IDS,
  requiresHardVideoProcessorDependency,
  resolveHardDependencyHealthForQuote,
  resolveQuoteVideoProcessorHealth,
} from './dependency-quote-gate';
import { preflightVideoProcessorHealth } from './capability-adapters';

describe('P0-E · dependency health vs static runtime_ready', () => {
  it('hard mux Quote blocked when static ready but dependency unhealthy', () => {
    const result = assertHardDependencyQuoteable({
      sourceType: 'crew',
      sourceId: 'official.short-video-mux',
      capability_health: {
        video_processor: {
          runtime_ready_static: true,
          dependency_healthy: false,
          notes: 'unbound',
        },
      },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('DEPENDENCY_UNHEALTHY');
    expect(result.details.runtime_ready_static_insufficient).toBe(true);
  });

  it('hard mux Quote blocked when health snapshot is null (unknown)', () => {
    const result = assertHardDependencyQuoteable({
      sourceType: 'crew',
      sourceId: 'official.short-video-mux',
      capability_health: null,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.details.reason).toBe('capability_health_missing');
  });

  it('hard mux Quote blocked when capability_health omitted (fail closed)', () => {
    const result = assertHardDependencyQuoteable({
      sourceType: 'crew',
      sourceId: 'official.short-video-mux',
    });
    expect(result.ok).toBe(false);
  });

  it('hard mux Quote allowed when dependency healthy', () => {
    const result = assertHardDependencyQuoteable({
      sourceType: 'crew',
      sourceId: 'official.short-video-mux',
      capability_health: {
        video_processor: {
          runtime_ready_static: true,
          dependency_healthy: true,
          backend: 'http',
        },
      },
    });
    expect(result.ok).toBe(true);
  });

  it('Snow optional mux is not a hard Quote dependency', () => {
    expect(OPTIONAL_MUX_CREW_IDS.has('official.snow-scene-short')).toBe(true);
    expect(
      requiresHardVideoProcessorDependency('crew', 'official.snow-scene-short'),
    ).toBe(false);
    const snow = assertHardDependencyQuoteable({
      sourceType: 'crew',
      sourceId: 'official.snow-scene-short',
      capability_health: null,
    });
    expect(snow.ok).toBe(true);

    const opt = preflightVideoProcessorHealth(
      {
        capability_health: {
          video_processor: {
            runtime_ready_static: true,
            dependency_healthy: false,
          },
        },
      },
      { dependency: 'optional' },
    );
    expect(opt.ok).toBe(true);
    expect(opt.defer).toBe(true);
    expect(opt.warning).toMatch(/mux_deferred/);
  });

  it('ADR-0013 durability remains pilot-only — hard gate does not expand Workflow crews', () => {
    const photo = assertHardDependencyQuoteable({
      sourceType: 'crew',
      sourceId: 'official.photo-restyle-size-pack',
      capability_health: null,
    });
    expect(photo.ok).toBe(true);
  });

  it('production resolve: unbound env → unhealthy snapshot', async () => {
    const snap = await resolveQuoteVideoProcessorHealth({});
    expect(snap.dependency_healthy).toBe(false);
    const map = await resolveHardDependencyHealthForQuote({
      sourceType: 'crew',
      sourceId: 'official.short-video-mux',
      videoProcessEnv: {},
    });
    expect(map?.video_processor?.dependency_healthy).toBe(false);
    const gated = assertHardDependencyQuoteable({
      sourceType: 'crew',
      sourceId: 'official.short-video-mux',
      capability_health: map,
    });
    expect(gated.ok).toBe(false);
  });
});
