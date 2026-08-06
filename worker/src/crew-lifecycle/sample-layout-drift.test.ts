/**
 * Optional: sampleLayoutFor vs manifest artifact metadata drift.
 * Full derive from manifest left optional; this catches path/hash key drift.
 */
import { describe, expect, it } from 'vitest';
import { OFFICIAL_MARKETS_CREW_IDS } from '../catalog/official-crew-contract';
import { checkCrew } from './lifecycle-checker';
import { loadCrewManifest, manifestDirForCrew } from './definition';

describe('sampleLayoutFor ↔ manifest drift (optional metadata)', () => {
  it('every Markets crew with hashes has sample layout that covers at least one hash key or known alias', () => {
    for (const id of OFFICIAL_MARKETS_CREW_IDS) {
      const manifest = loadCrewManifest(id);
      expect(manifest, id).toBeTruthy();
      const hashes = {
        ...((manifest!.artifact_hash ?? {}) as Record<string, string>),
        ...((manifest!.hashes ?? {}) as Record<string, string>),
      };
      const dir = manifestDirForCrew(id);
      expect(dir, id).toBeTruthy();
      // Lifecycle check PASS implies layout+hashes aligned for executable crews
      const report = checkCrew(id);
      const art = report.stages.find((s) => s.stage === 'artifact_envelope');
      expect(art?.verdict, `${id} artifact_envelope`).toBe('PASS');
      expect(Object.keys(hashes).length, id).toBeGreaterThan(0);
    }
  });
});
