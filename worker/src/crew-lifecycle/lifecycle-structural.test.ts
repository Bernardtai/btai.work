/**
 * Structural red→green: wrong input mode, unhealthy capability, preview lineage mismatch.
 */

import { describe, expect, it } from 'vitest';
import { SEEDREAM_PIXEL_MIN } from '../providers/runware';
import {
  checkCrew,
  checkAllOfficialCrews,
  summarizeReports,
  preflightRiverflowNegativePrompt,
  preflightSeedreamPixels,
  preflightOutpaintExtents,
  preflightVideoProcessorHealth,
  assertExactPreviewLineage,
  validateArtifactEnvelope,
  resolveOfficialCrewInputMode,
  STRUCTURAL_INCIDENT_SEEDS,
  validateIncidentFixture,
} from './index';

describe('lifecycle structural failures (red-capable)', () => {
  it('FAILS when input_mode_override disagrees with canonical (wrong input mode)', () => {
    const report = checkCrew('official.structured-pdf-studio', {
      skipManifest: true,
      ctx: {
        input_mode_override: {
          purpose: 'snow_photo',
          accept: 'image/jpeg',
          needsImage: true,
          needsText: false,
          showUpload: true,
        },
      },
    });
    const inputStage = report.stages.find((s) => s.stage === 'input_mode');
    expect(inputStage?.verdict).toBe('FAIL');
    expect(inputStage?.detail).toMatch(/snow_photo|text_brief/);
    expect(report.overall).toBe('FAIL');
  });

  it('FAILS hard mux when video_processor static-ready but dependency unhealthy', () => {
    const report = checkCrew('official.short-video-mux', {
      skipManifest: true,
      ctx: {
        capability_health: {
          video_processor: {
            runtime_ready_static: true,
            dependency_healthy: false,
            notes: 'VIDEO_PROCESSOR_HTTP_URL unbound',
          },
        },
      },
    });
    expect(report.stages.some((s) => s.verdict === 'FAIL' && /video_processor|unhealthy|hard/i.test(s.detail))).toBe(
      true,
    );
    expect(report.overall).toBe('FAIL');
  });

  it('WARN/defer optional mux on snow when unhealthy — does not hard-fail preflight alone', () => {
    const snow = checkCrew('official.snow-scene-short', {
      skipManifest: true,
      ctx: {
        capability_health: {
          video_processor: {
            runtime_ready_static: true,
            dependency_healthy: false,
            notes: 'mux_deferred',
          },
        },
      },
    });
    const preflightFails = snow.stages.filter(
      (s) => s.stage === 'capability_preflight' && s.verdict === 'FAIL',
    );
    expect(preflightFails).toHaveLength(0);
    expect(
      snow.stages.some(
        (s) =>
          (s.stage === 'capability_preflight' || s.stage === 'runtime_health') &&
          s.verdict === 'WARN',
      ),
    ).toBe(true);
  });

  it('FAILS preview lineage when html_marketing_restyle or source not in outputs', () => {
    const marketing = checkCrew('official.structured-pdf-studio', {
      skipManifest: true,
      ctx: {
        preview_lineage: {
          source_artifact_sha256: 'a'.repeat(64),
          preview_sha256: 'b'.repeat(64),
          renderer: 'html_marketing_restyle',
          renderer_version: 'marketing@1',
          rendered_at: '2026-08-02T00:00:00.000Z',
          honesty_note_en: 'Looks like a Word screenshot',
        },
      },
    });
    expect(marketing.stages.some((s) => s.stage === 'preview_lineage' && s.verdict === 'FAIL')).toBe(
      true,
    );

    const env = validateArtifactEnvelope({
      crew_id: 'official.structured-pdf-studio',
      mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      source_hashes: {},
      output_hashes: { 'sample.docx': 'c'.repeat(64) },
    });
    expect(env.ok).toBe(true);
    if (!env.ok) return;
    const mismatch = assertExactPreviewLineage(env.envelope, {
      source_artifact_sha256: 'd'.repeat(64),
      preview_sha256: 'e'.repeat(64),
      renderer: 'honest_text_extract',
      renderer_version: 'v1',
      rendered_at: '2026-08-02T00:00:00.000Z',
      honesty_note_en: 'Download to view layout — not a Word page raster',
    });
    expect(mismatch.ok).toBe(false);
    expect(mismatch.ok === false && mismatch.reason).toMatch(/not in output_hashes|homologous/);
  });
});

describe('capability adapters', () => {
  it('rejects Seedream pixels below band and missing size; Riverflow negativePrompt', () => {
    expect(preflightSeedreamPixels({ image_pixels: 1024 * 1024 }).ok).toBe(false);
    expect(preflightSeedreamPixels({}).ok).toBe(false);
    expect(preflightSeedreamPixels({ image_pixels: SEEDREAM_PIXEL_MIN }).ok).toBe(true);
    expect(preflightRiverflowNegativePrompt({ includes_negative_prompt: true }).ok).toBe(false);
    expect(preflightRiverflowNegativePrompt({ includes_negative_prompt: false }).ok).toBe(true);
  });

  it('rejects zero or missing outpaint extents', () => {
    expect(preflightOutpaintExtents({}).ok).toBe(false);
    expect(
      preflightOutpaintExtents({
        outpaint_extents: { top: 0, bottom: 0, left: 0, right: 0 },
      }).ok,
    ).toBe(false);
    expect(
      preflightOutpaintExtents({
        outpaint_extents: { top: 100, bottom: 100, left: 0, right: 0 },
      }).ok,
    ).toBe(true);
  });

  it('distinguishes hard vs optional video_processor health', () => {
    const unhealthy = {
      capability_health: {
        video_processor: { runtime_ready_static: true, dependency_healthy: false },
      },
    };
    expect(preflightVideoProcessorHealth(unhealthy, { dependency: 'hard' }).ok).toBe(false);
    const opt = preflightVideoProcessorHealth(unhealthy, { dependency: 'optional' });
    expect(opt.ok).toBe(true);
    expect(opt.defer).toBe(true);
  });
});

describe('lifecycle checker — 12 Markets crews', () => {
  it('PASS all 12 official Markets crews against live manifests + ledger invariant', () => {
    const reports = checkAllOfficialCrews();
    const summary = summarizeReports(reports);
    if (!summary.all_pass) {
      // eslint-disable-next-line no-console
      console.error(JSON.stringify(summary.failures, null, 2));
    }
    expect(summary.pass).toBe(12);
    expect(summary.fail).toBe(0);
    expect(summary.all_pass).toBe(true);
    for (const r of reports) {
      expect(r.markets_executable).toBe(true);
    }
  });

  it('canonical input modes cover all Markets crews (no id-guessing)', () => {
    const purposes = {
      'official.structured-pdf-studio': 'text_brief',
      'official.idea-to-video-concept': 'text_brief',
      'official.social-post-pack': 'text_brief',
      'official.qa-polished-brief-pack': 'text_brief',
      'official.brand-visual-draft': 'text_brief',
      'official.photo-restyle-size-pack': 'image_edit',
      'official.mobile-wallpaper-outpaint': 'text_brief',
      'official.structured-illustrated-pdf': 'text_brief',
      'official.research-brief': 'text_brief',
      'official.document-intelligence': 'document_upload',
      'official.short-video-mux': 'video_audio_mux',
      'official.snow-scene-short': 'snow_photo',
    } as const;
    for (const [id, purpose] of Object.entries(purposes)) {
      expect(resolveOfficialCrewInputMode(id).purpose).toBe(purpose);
    }
  });
});

describe('incident registry', () => {
  it('validates structural incident seeds and rejects secrets', () => {
    for (const seed of STRUCTURAL_INCIDENT_SEEDS) {
      const v = validateIncidentFixture(seed);
      expect(v.ok).toBe(true);
    }
    expect(
      validateIncidentFixture({
        id: 'bad',
        class: 'provider',
        failure_class: 'provider',
        summary: 'x',
        red_test: 't.ts',
        fixed: false,
        reproducer: 'seedream_missing_size',
        expected_pre_fix_failure: 'x',
        api_key: 'sk-leak',
      }).ok,
    ).toBe(false);
  });

  it('loads on-disk incident fixtures and runs reproducers', async () => {
    const { loadIncidentFixtures, runIncidentFixtures } = await import('./incident-registry');
    const fixtures = loadIncidentFixtures();
    expect(fixtures.length).toBeGreaterThanOrEqual(3);
    const run = runIncidentFixtures(fixtures);
    expect(run.has_regression_failure).toBe(false);
    expect(run.ok).toBe(true);
  });

  it('keeps plan/official-crew-input-modes.json in sync with Workers TS data', async () => {
    const { readFileSync } = await import('node:fs');
    const { join, dirname } = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const root = join(dirname(fileURLToPath(import.meta.url)), '../../..');
    const json = JSON.parse(
      readFileSync(join(root, 'plan/official-crew-input-modes.json'), 'utf8'),
    ) as { by_crew_id: Record<string, string> };
    const { OFFICIAL_CREW_INPUT_MODES_DOC } = await import('./input-modes-data');
    expect(json.by_crew_id).toEqual({ ...OFFICIAL_CREW_INPUT_MODES_DOC.by_crew_id });
  });
});
