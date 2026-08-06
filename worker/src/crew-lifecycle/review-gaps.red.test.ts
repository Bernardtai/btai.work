/**
 * Review-driven red→green: prove audit-only / OR watering / traversal / tampered bytes gaps.
 * These tests must FAIL on the pre-fix implementation and PASS after remediation.
 */
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  checkCrew,
  preflightSeedreamPixels,
  preflightOutpaintExtents,
  scaffoldOfficialCrew,
  resolveScaffoldPaths,
  assertExactPreviewLineage,
  validateArtifactEnvelopeOnDisk,
  sha256Hex,
} from './index';
import { createRunwareClient } from '../providers/runware';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');

describe('C2 red: executable missing lineage must FAIL (not WARN/PASS)', () => {
  it('fails when executable crew has no preview_lineage in context and forced empty', () => {
    // Social historically lacked preview_lineage — after fix this uses real manifest;
    // synthetic override still proves fail-closed when lineage absent on executable.
    const report = checkCrew('official.social-post-pack', {
      ctx: {
        force_missing_preview_lineage: true,
      },
    });
    const preview = report.stages.find((s) => s.stage === 'preview_lineage');
    expect(preview?.verdict).toBe('FAIL');
    expect(report.overall).toBe('FAIL');
  });
});

describe('C1 red: Seedream missing size must not PASS; Riverflow submit path omits/fails NP', () => {
  it('preflightSeedreamPixels fails closed when size missing', () => {
    const r = preflightSeedreamPixels({});
    expect(r.ok).toBe(false);
    expect(r.detail).toMatch(/size required|missing/i);
  });

  it('Riverflow I2I submit path rejects negativePrompt (mocked fetch never sees the field)', async () => {
    const bodies: unknown[] = [];
    const fetchImpl = async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '[]')) as unknown[];
      bodies.push(body);
      // Simulate provider rejecting unsupportedParameter if NP sneaks through
      const task = (body[0] as Record<string, unknown>) ?? {};
      if ('negativePrompt' in task) {
        return new Response(
          JSON.stringify({
            data: [
              {
                taskType: 'imageInference',
                taskUUID: task.taskUUID,
                error: { code: 'unsupportedParameter', message: 'negativePrompt' },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          data: [
            {
              taskType: 'imageInference',
              taskUUID: task.taskUUID,
              status: 'success',
              imageURL: 'https://example.test/out.png',
              cost: 0.02,
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    };
    // Tiny PNG
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    );
    const rw = createRunwareClient({ apiKey: 'test-key', fetchImpl: fetchImpl as typeof fetch });
    // Must throw before/at submit — not silently send negativePrompt
    await expect(
      rw.submitAndPollI2I({
        model: 'sourceful:riverflow-2.0@fast',
        prompt: 'restyle',
        imageDataUrl: `data:image/png;base64,${png.toString('base64')}`,
        taskUUID: '00000000-0000-4000-8000-000000000001',
        negativePrompt: 'blurry, watermark',
      }),
    ).rejects.toThrow(/negativePrompt|RIVERFLOW/i);

    // If a request was built, it must not contain negativePrompt
    for (const b of bodies) {
      const task = (b as Record<string, unknown>[])[0] ?? {};
      expect(task).not.toHaveProperty('negativePrompt');
    }
  });
});

describe('C1 red: outpaint missing extents fail closed for execute', () => {
  it('preflightOutpaintExtents fails when extents missing', () => {
    const r = preflightOutpaintExtents({});
    expect(r.ok).toBe(false);
  });
});

describe('R4 red: scaffold rejects traversal / absolute / encoded paths', () => {
  it('rejects slash, backslash, .., percent-encoding, absolute', () => {
    for (const id of [
      'official.foo/../bar',
      'official.foo\\bar',
      'official.%2e%2e/x',
      'official./abs',
      'official..evil',
      'official.',
    ]) {
      expect(() => scaffoldOfficialCrew({
        id,
        outcome: 'x',
        primary_output: 'markdown',
        primary_mime: 'text/markdown',
        worker_ids: ['writer.mid.gemini-3.5-flash-lite'],
      })).toThrow(/slug|invalid|official\./i);
    }
  });

  it('resolved paths stay under catalog/design roots', () => {
    const r = scaffoldOfficialCrew({
      id: 'official.safe-scaffold-demo',
      outcome: 'x',
      primary_output: 'markdown',
      primary_mime: 'text/markdown',
      worker_ids: ['writer.mid.gemini-3.5-flash-lite'],
    });
    const resolved = resolveScaffoldPaths(r, ROOT);
    for (const p of resolved.absolute_paths) {
      expect(p.startsWith(join(ROOT, 'worker/src/catalog')) || p.startsWith(join(ROOT, 'design/official-crews'))).toBe(
        true,
      );
      expect(p.includes('..')).toBe(false);
    }
  });
});

describe('C3 red: eval must not OR-water plan checks; production resolver shared', () => {
  it('exports production official crew resolver from planner (not eval-only toy)', async () => {
    const planner = await import('../planner/official-crew-resolver');
    expect(typeof planner.resolveOfficialCrewForIntent).toBe('function');
    // Eval harness must import the same symbol
    const harnessSrc = readFileSync(
      join(ROOT, 'worker/src/assistant-eval/harness.ts'),
      'utf8',
    );
    expect(harnessSrc).toMatch(/resolveOfficialCrewForIntent/);
    expect(harnessSrc).not.toMatch(/planOk \|\| /);
    expect(harnessSrc).not.toMatch(/matchOfficialCrewForIntent/);
  });
});

describe('R6 red: tampered preview bytes fail envelope validation', () => {
  it('FAILS when preview file bytes do not match preview_sha256', () => {
    const sample = join(ROOT, 'apps/web/public/crew-samples/social-post-post-1.png');
    expect(existsSync(sample)).toBe(true);
    const real = sha256Hex(readFileSync(sample));
    const tampered = createHash('sha256').update(Buffer.from('tampered')).digest('hex');
    const env = validateArtifactEnvelopeOnDisk({
      crew_id: 'official.social-post-pack',
      mime: 'image/png',
      root: ROOT,
      outputs: [
        {
          name: 'post-1.png',
          path: 'design/official-crews/social-post-pack/post-1.png',
          claimed_sha256: real,
        },
      ],
      preview: {
        path: 'apps/web/public/crew-samples/social-post-post-1.png',
        claimed_sha256: tampered,
      },
      lineage: {
        source_artifact_sha256: real,
        preview_sha256: tampered,
        renderer: 'image_thumbnail',
        renderer_version: 'test@1',
        rendered_at: '2026-08-02T00:00:00.000Z',
        honesty_note_en: 'Thumbnail from exact downloadable post-1.png',
      },
    });
    expect(env.ok).toBe(false);
    expect(env.ok === false && env.reason).toMatch(/preview|sha|tamper|mismatch/i);
  });
});
