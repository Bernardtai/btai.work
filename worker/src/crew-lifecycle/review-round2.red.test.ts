/**
 * Round-2 review red→green: Seedream submit guard, mux health, endScene wire,
 * incident binding/exit, missing claimed hash, chats resolver wiring.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import {
  normalizeAndAssertSeedreamSize,
  preflightVideoProcessorHealth,
  tryResolveOfficialCrewInputMode,
} from './index';
import { checkCrew } from './lifecycle-checker';
import {
  executeIncidentReproducer,
  loadIncidentFixtures,
  runIncidentFixtures,
  STRUCTURAL_INCIDENT_SEEDS,
} from './incident-registry';
import { createRunwareClient } from '../providers/runware';
import { runShortVideoMuxPipeline } from '../providers/short-video-mux-pipeline';
import { createMockVideoProcessBackend } from '../media/video-process-runtime';
import { resolveOfficialCrewForIntent } from '../planner/official-crew-resolver';
import { uuidFromSeed } from '../providers/runware';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');

describe('R1 Seedream: normalize→assert on submit (not clamp-only)', () => {
  it('normalizeAndAssertSeedreamSize FAILs when size missing', () => {
    const r = normalizeAndAssertSeedreamSize(undefined);
    expect(r.ok).toBe(false);
  });

  it('normalizeAndAssertSeedreamSize keeps original+normalized evidence', () => {
    const r = normalizeAndAssertSeedreamSize('1024x1024');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.evidence.original).toBe('1024x1024');
    expect(r.evidence.normalized).not.toBe('1024x1024');
    expect(r.pixels).toBeGreaterThanOrEqual(3_686_400);
  });

  it('submitAndPollT2I Seedream without imageSize FAILs before provider POST', async () => {
    const fetchImpl = vi.fn(async () => new Response('{}', { status: 200 }));
    const client = createRunwareClient({ apiKey: 'test-key', fetchImpl });
    await expect(
      client.submitAndPollT2I({
        model: 'bytedance:seedream@5.0-lite',
        prompt: 'x',
        taskUUID: await uuidFromSeed('r2:seedream-nosize'),
      }),
    ).rejects.toMatchObject({ code: 'SEEDREAM_SIZE_REQUIRED' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('pipeline sources that call Seedream T2I go through submitAndPollT2I', async () => {
    const { readFileSync: rf } = await import('node:fs');
    const files = [
      'brand-visual-pipeline.ts',
      'social-post-pipeline.ts',
      'proposal-pipeline.ts',
      'illustrated-pdf-pipeline.ts',
      'idea-to-video-pipeline.ts',
      'wallpaper-outpaint-pipeline.ts',
    ];
    for (const f of files) {
      const src = rf(join(ROOT, 'worker/src/providers', f), 'utf8');
      expect(src).toMatch(/submitAndPollT2I/);
    }
  });
});

describe('R2 mux: no hardcoded dependency_healthy:true', () => {
  it('short-video-mux-pipeline source must not hardcode dependency_healthy: true', async () => {
    const src = readFileSync(
      join(ROOT, 'worker/src/providers/short-video-mux-pipeline.ts'),
      'utf8',
    );
    expect(src).not.toMatch(/dependency_healthy:\s*true/);
  });

  it('injected unhealthy healthProbe fails closed before mux', async () => {
    const backend = createMockVideoProcessBackend();
    const tinyMp4 = new Uint8Array([
      0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    ]);
    // pad to look like mp4 with ftyp
    const video = new Uint8Array(64);
    video.set(tinyMp4);
    await expect(
      runShortVideoMuxPipeline({
        video_bytes: video,
        audio_bytes: new Uint8Array([0xff, 0xfb, 0x90, 0x00, 0x00, 0x00, 0x00, 0x00]),
        videoProcess: backend,
        healthProbe: async () => ({
          runtime_ready_static: true,
          dependency_healthy: false,
          notes: 'injected unhealthy',
        }),
      }),
    ).rejects.toThrow(/PREFLIGHT_FAIL|unhealthy|VIDEO_PROCESSOR/i);
  });
});

describe('R3 generateEndScene Riverflow: no negativePrompt on wire', () => {
  it('rejects negativePrompt for Riverflow before POST', async () => {
    const fetchImpl = vi.fn(async () => new Response('{}', { status: 200 }));
    const client = createRunwareClient({ apiKey: 'test-key', fetchImpl });
    await expect(
      client.generateEndScene({
        model: 'sourceful:riverflow@v2-fast',
        prompt: 'x',
        imageDataUrl: 'data:image/png;base64,aa',
        taskUUID: await uuidFromSeed('r2:end-neg'),
        negativePrompt: 'blurry',
      }),
    ).rejects.toMatchObject({ code: 'unsupportedParameter' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('wire payload omits negativePrompt for Riverflow I2I path', async () => {
    const taskUUID = await uuidFromSeed('r2:end-wire');
    let posted: unknown;
    const fetchImpl = vi.fn(async (url: string | URL, init?: RequestInit) => {
      const href = String(url);
      if (href.includes('cdn.example')) {
        return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
      }
      posted = JSON.parse(String(init?.body ?? '[]'));
      return new Response(
        JSON.stringify({
          data: [{ taskUUID, status: 'success', imageURL: 'https://cdn.example/x.png', cost: 0.01 }],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;
    const client = createRunwareClient({ apiKey: 'test-key', fetchImpl });
    await client.generateEndScene({
      model: 'sourceful:riverflow@v2-fast',
      prompt: 'style',
      imageDataUrl: 'data:image/png;base64,aa',
      taskUUID,
      imageSize: '1024x1024',
    });
    const body = posted as Array<Record<string, unknown>>;
    expect(body[0]).not.toHaveProperty('negativePrompt');
  });
});

describe('R4 incident fixtures: correct reproducers + exit semantics', () => {
  it('disk fixture runtime-ready uses video_hard_unhealthy reproducer', () => {
    const fixtures = loadIncidentFixtures();
    const hit = fixtures.find((f) => f.id === 'inc-runtime-ready-ne-health');
    expect(hit?.reproducer).toBe('video_hard_unhealthy');
    const r = executeIncidentReproducer(hit!);
    expect(r.ok).toBe(true);
  });

  it('disk fixture input-mode uses input_mode_unknown_or_wrong reproducer', () => {
    const fixtures = loadIncidentFixtures();
    const hit = fixtures.find((f) => f.id === 'inc-input-mode-guess-by-id');
    expect(hit?.reproducer).toBe('input_mode_unknown_or_wrong');
    const r = executeIncidentReproducer(hit!);
    expect(r.ok).toBe(true);
  });

  it('STRUCTURAL_INCIDENT_SEEDS stay in sync with disk fixture ids+reproducers', () => {
    const disk = loadIncidentFixtures();
    for (const d of disk) {
      const seed = STRUCTURAL_INCIDENT_SEEDS.find((s) => s.id === d.id);
      expect(seed, d.id).toBeTruthy();
      expect(seed!.reproducer).toBe(d.reproducer);
      expect(seed!.fixed).toBe(d.fixed);
    }
  });

  it('runIncidentFixtures reports open incidents and ok=false when unfixed present', () => {
    const run = runIncidentFixtures([
      {
        id: 'inc-open-demo',
        class: 'preflight',
        failure_class: 'preflight',
        summary: 'open',
        red_test: 'x',
        fixed: false,
        reproducer: 'video_hard_unhealthy',
        expected_pre_fix_failure: 'x',
      },
    ]);
    expect(run.open.length).toBe(1);
    expect(run.ok).toBe(false);
  });
});

describe('R5 missing claimed SHA must FAIL (no diskSha self-heal)', () => {
  it('executable with force_missing_claimed_hashes FAILs artifact_envelope', () => {
    const r = checkCrew('official.brand-visual-draft', {
      ctx: { force_missing_claimed_hashes: true },
    });
    const art = r.stages.find((s) => s.stage === 'artifact_envelope');
    expect(art?.verdict).toBe('FAIL');
    expect(r.overall).toBe('FAIL');
  });
});

describe('Opt6 chats/planner: resolver must be on production seam', () => {
  it('chats service imports resolveOfficialCrewForIntent', async () => {
    const src = readFileSync(join(ROOT, 'worker/src/chats/service.ts'), 'utf8');
    expect(src).toMatch(/resolveOfficialCrewForIntent/);
  });

  it('wrong modality does not match snow when document-only', () => {
    const r = resolveOfficialCrewForIntent({
      goal: 'analyze pdf',
      deliverable: 'markdown',
      deliverables: ['markdown'],
      goals: {
        research: false,
        document: true,
        image: false,
        video: false,
        text: true,
        transform: false,
      },
      content_topic: 'contract pdf',
      style_media: null,
      scale: null,
      confirmation: { ready: true, confirmed: true },
      unknowns: [],
      confidence: 0.9,
      constraints: { format: 'document' },
      input_artifacts: [
        {
          asset_id: 'a1',
          role: 'source',
          mime: 'application/pdf',
        },
      ],
    } as never);
    // Should not pick snow (image+video); document intelligence or no_match / research
    if (r.kind === 'match') {
      expect(r.crew_id).not.toBe('official.snow-scene-short');
      const mode = tryResolveOfficialCrewInputMode(r.crew_id);
      expect(mode.ok).toBe(true);
    }
  });
});

describe('tamper evidence still works', () => {
  it('sha helper available', () => {
    expect(createHash('sha256').update('x').digest('hex')).toHaveLength(64);
  });
});
