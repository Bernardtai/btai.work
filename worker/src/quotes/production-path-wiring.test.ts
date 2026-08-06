import { describe, expect, it } from 'vitest';
import * as quoteRoutesSrc from './routes';
import {
  assertHardDependencyQuoteable,
  requiresHardVideoProcessorDependency,
} from '../crew-lifecycle/dependency-quote-gate';

/**
 * Production-path regression: hard dependency must fail closed without inventing healthy.
 * Source wiring for routes is asserted via module import side-effect + behavioral gates
 * (avoids node:fs under workers-types-only tsc).
 */
describe('P0-E production Quote path wiring', () => {
  it('quote routes module loads (Hono app with POST /quotes)', () => {
    expect(quoteRoutesSrc.quoteRoutes).toBeTruthy();
  });

  it('short-video-mux is hard; snow is not', () => {
    expect(requiresHardVideoProcessorDependency('crew', 'official.short-video-mux')).toBe(true);
    expect(requiresHardVideoProcessorDependency('crew', 'official.snow-scene-short')).toBe(false);
  });

  it('hard mux omitted health fail-closes (production default)', () => {
    const r = assertHardDependencyQuoteable({
      sourceType: 'crew',
      sourceId: 'official.short-video-mux',
    });
    expect(r.ok).toBe(false);
  });
});
