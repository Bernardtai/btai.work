/**
 * Standards/Spec review follow-up regressions.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { opaqueWorkerRef } from '../catalog/projection';
import { loadSeedCatalog } from '../catalog/seed';
import { createMyCrew } from '../crews/service';
import {
  createMockProviderRegistry,
  resetProviderRegistry,
  setProviderRegistry,
} from '../providers/registry';
import {
  createKvProviderHealth,
  createMemoryProviderHealth,
  comparableWorkerCostCredits,
} from '../providers/health';
import { sanitizeProviderErrorForConsumer } from '../providers/failure-classify';
import { getInlineTaskQueue, resetInlineTaskQueue } from '../queue/inline';
import { processTaskQueueMessage } from '../queue/consumer';
import { createQuote } from '../quotes/service';
import {
  buildDeterministicPdfCrewPlanResult,
  applyChoiceToBrief,
  briefWantsIllustrations,
  emptyBrief,
  normalizeConfirmedBrief,
  listPlannerWorkerContext,
} from '../planner';
import type { PlannerWorkerContext } from '../planner/types';
import {
  createTaskFromQuote,
  getTask,
  replanRemainingFromFailedTask,
} from '../tasks/service';
import { createTestDatabase, createTestEnv, seedAuthSession } from '../test/sqlite-db';
import { encodePngRgba } from '../skills/handlers/png-fit';
import { defaultSkillRunner } from '../skills';
import { assembleMarkdownToPdf } from '../skills/handlers/pdf-from-markdown';

describe('review: multi-turn choice clears sticky image', () => {
  it('explicit confirm_downgrade_no_images clears image; text-only alone does not', () => {
    let brief = normalizeConfirmedBrief({
      ...emptyBrief(),
      deliverable: 'pdf',
      content_topic: '螢光蛙',
      style_media: '含插圖',
      scale: '五頁',
      goals: { ...emptyBrief().goals, text: true, document: true, image: true },
      confirmed: true,
    });
    expect(briefWantsIllustrations(brief)).toBe(true);
    expect(applyChoiceToBrief(brief, 'style_media', 'text-only')).toBeNull();
    brief = applyChoiceToBrief(brief, 'style_media', 'confirm_downgrade_no_images')!;
    brief = normalizeConfirmedBrief({ ...brief, confirmed: true });
    expect(brief.goals.image).toBe(false);
    expect(briefWantsIllustrations(brief)).toBe(false);
  });
});

describe('review: illustrated without designer → capability gap', () => {
  it('never silently degrades to text-only PDF', async () => {
    const catalog = loadSeedCatalog();
    const allowlist: PlannerWorkerContext[] = [];
    for (const id of [
      'writer.mid.gemini-3.5-flash-lite',
      'document_assembler.utility.local',
    ]) {
      const w = catalog.workers.find((x) => x.id === id)!;
      allowlist.push({
        worker_ref: await opaqueWorkerRef(w.id),
        role_title: w.role_title!,
        search_tags: w.search_tags,
        output_modalities: w.output_modalities,
        io_contract: w.io_contract,
        abilities: {},
      });
    }
    const result = buildDeterministicPdfCrewPlanResult(
      'Topic: frog\nStyle: 含插圖\nOutput: pdf',
      allowlist,
      { includeIllustrations: true },
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.kind).toBe('capability_gap');
    expect(result.message).toMatch(/插圖|影像|設計師/);
    expect(result.message).not.toMatch(/已改成純文字/);
  });
});

describe('review: researcher before writer when research goal', () => {
  it('orders researcher → writer → assembler for research+pdf no-image', async () => {
    const catalog = loadSeedCatalog();
    const allowlist: PlannerWorkerContext[] = [];
    for (const id of [
      'researcher.junior.deepseek-v4-flash',
      'writer.mid.gemini-3.5-flash-lite',
      'document_assembler.utility.local',
    ]) {
      const w = catalog.workers.find((x) => x.id === id)!;
      allowlist.push({
        worker_ref: await opaqueWorkerRef(w.id),
        role_title: w.role_title!,
        tier: w.tier,
        search_tags: w.search_tags,
        output_modalities: w.output_modalities,
        io_contract: w.io_contract,
        abilities: {},
      });
    }
    const brief = normalizeConfirmedBrief({
      ...emptyBrief(),
      deliverable: 'pdf',
      content_topic: '螢光蛙技術分析',
      style_media: '文字為主，無需插圖',
      scale: '五頁',
      goals: {
        ...emptyBrief().goals,
        research: true,
        text: true,
        document: true,
        image: false,
      },
      confirmed: true,
    });
    const result = buildDeterministicPdfCrewPlanResult('research pdf', allowlist, {
      includeIllustrations: false,
      brief,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.steps.length).toBe(3);
    expect(result.plan.steps[0]!.role_label).toMatch(/研究/);
    expect(result.plan.steps[1]!.role_label).toMatch(/文員|作家|撰/);
    expect(result.plan.steps[2]!.expected_output).toBe('pdf');
  });
});

describe('review: KV health half-open + planning filter', () => {
  it('persists open across stores; half-open allows one probe then re-opens on failure', async () => {
    const kvData = new Map<string, string>();
    const kv = {
      async get(key: string) {
        return kvData.get(key) ?? null;
      },
      async put(key: string, value: string) {
        kvData.set(key, value);
      },
      async delete(key: string) {
        kvData.delete(key);
      },
    } as unknown as KVNamespace;

    let now = 1_000_000;
    const healthA = createKvProviderHealth(kv, {
      openThreshold: 2,
      ttlMs: 1000,
      now: () => now,
    });
    const key = {
      provider: 'runware',
      model_id: 'seedream-test',
      execution_region: 'worker-egress',
    };
    await healthA.recordFailure({ ...key, kind: 'timeout' });
    await healthA.recordFailure({ ...key, kind: 'timeout' });
    expect(await healthA.isCircuitOpen(key)).toBe(true);

    // New isolate (fresh memory, same KV) still sees open.
    const healthB = createKvProviderHealth(kv, {
      openThreshold: 2,
      ttlMs: 1000,
      now: () => now,
    });
    expect(await healthB.isCircuitOpen(key)).toBe(true);

    // TTL expiry → half-open probe allowed once.
    now += 2000;
    expect(await healthB.isCircuitOpen(key)).toBe(false);
    expect(await healthB.isHalfOpen(key)).toBe(true);
    // Second probe while inflight → blocked.
    expect(await healthB.isCircuitOpen(key)).toBe(true);

    // Failed probe re-opens.
    await healthB.recordFailure({ ...key, kind: 'timeout' });
    expect(await healthB.isCircuitOpen(key)).toBe(true);
  });

  it('circuit-open image binding excluded from planning allowlist', async () => {
    const db = await createTestDatabase(true);
    const kvData = new Map<string, string>();
    const kv = {
      async get(key: string) {
        return kvData.get(key) ?? null;
      },
      async put(key: string, value: string) {
        kvData.set(key, value);
      },
      async delete(key: string) {
        kvData.delete(key);
      },
    } as unknown as KVNamespace;

    const catalog = loadSeedCatalog();
    const designer = catalog.workers.find(
      (w) => w.id === 'graphic_designer.junior.seedream-5.0-lite',
    )!;
    const binding = designer.bindings![0]!;
    const health = createKvProviderHealth(kv, { openThreshold: 1 });
    await health.recordFailure({
      provider: binding.provider,
      model_id: binding.provider_model_id,
      execution_region: 'worker-egress',
      kind: 'temporary_unavailable',
    });

    const allowlist = await listPlannerWorkerContext(db, {
      environment: 'test',
      kv,
      execution_region: 'worker-egress',
    });
    const designerRef = await opaqueWorkerRef(designer.id);
    expect(allowlist.some((w) => w.worker_ref === designerRef)).toBe(false);
    // Writer still present.
    expect(allowlist.some((w) => /文員|作家|撰/i.test(w.role_title))).toBe(true);
  });
});

describe('review: cost ranking uses rate card not priority', () => {
  it('marks token-only cards as unknown cost', () => {
    const catalog = loadSeedCatalog();
    const writer = catalog.workers.find((w) => w.id === 'writer.mid.gemini-3.5-flash-lite')!;
    const cost = comparableWorkerCostCredits(catalog.rate_cards, writer.rate_card_ids);
    expect(cost.cost_unknown).toBe(true);
    expect(cost.cost_credits).toBeNull();
  });
});

describe('review: sanitize consumer failure payload', () => {
  it('strips model/provider/catalog ids from consumer message', () => {
    const msg = sanitizeProviderErrorForConsumer(
      'Runware deepseek:v4@flash failed via openrouter for graphic_designer.junior.seedream-5.0-lite',
    );
    expect(msg).not.toMatch(/runware|openrouter|deepseek|seedream|graphic_designer/i);
  });

  it('text Lane B timeout+missing-key is not shown as 影像供應商', () => {
    const msg = sanitizeProviderErrorForConsumer(
      'openrouter:deepseek/x: PROVIDER_TIMEOUT | runware:deepseek:v4@flash: RUNWARE_API_KEY_MISSING',
      { workerId: 'researcher.junior.deepseek-v4-flash' },
    );
    expect(msg).not.toMatch(/影像/);
    expect(msg).toMatch(/文字/);
  });
});

describe('review: replan swap changes worker and preserves checkpoint', () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>;
  let env: ReturnType<typeof createTestEnv>;

  beforeEach(async () => {
    resetProviderRegistry();
    setProviderRegistry(createMockProviderRegistry());
    resetInlineTaskQueue();
    db = await createTestDatabase(true);
    env = createTestEnv(db, { RUNWARE_API_KEY: 'test-runware-key' });
    getInlineTaskQueue().setHandler(async (message) => {
      await processTaskQueueMessage(message, env);
    });
    await seedAuthSession(db, env);
    vi.unstubAllGlobals();
  });

  it('approved replacement_worker_ref swaps failed image step; markdown checkpoint kept', async () => {
    const writerRef = await opaqueWorkerRef('writer.mid.gemini-3.5-flash-lite');
    const designerRef = await opaqueWorkerRef('graphic_designer.junior.seedream-5.0-lite');
    const assemblerRef = await opaqueWorkerRef('document_assembler.utility.local');
    // Alternate still-image runtime_ready worker with a binding (not the failed designer).
    const altGenRef = await opaqueWorkerRef('image_extender.utility.runware');

    const crew = await createMyCrew(db, 'test-user-1', {
      title: 'Illustrated PDF replan',
      steps: [
        {
          id: 's1',
          step_order: 1,
          worker_ref: writerRef,
          role_label: '中級文員',
          prompt: 'Write markdown about frogs',
          reads: ['user_input'],
          writes: ['step_1_output'],
        },
        {
          id: 's2',
          step_order: 2,
          worker_ref: designerRef,
          role_label: '初級設計師',
          prompt: 'Subject: frog\nStyle: editorial',
          reads: ['user_input'],
          writes: ['step_2_output'],
          config: { expected_output: 'image' },
        },
        {
          id: 's3',
          step_order: 3,
          worker_ref: assemblerRef,
          role_label: '文件組裝',
          prompt: 'Assemble PDF',
          reads: ['step_1_output', 'step_2_output'],
          writes: ['step_3_output'],
          config: { embed_images: true },
        },
      ],
    });

    // Fail designer (step 2) after writer succeeds — no Runware key.
    const failEnv = createTestEnv(db, { RUNWARE_API_KEY: '' });
    getInlineTaskQueue().setHandler(async (message) => {
      await processTaskQueueMessage(message, failEnv);
    });

    const quote = await createQuote(
      db,
      'test-user-1',
      'crew',
      crew.id,
      { text: 'frog illustrated pdf' },
      'test',
    );
    const created = await createTaskFromQuote(failEnv, 'test-user-1', quote.id, {
      text: 'frog illustrated pdf',
    });
    await getInlineTaskQueue().drain();
    const failed = await getTask(failEnv.DB, 'test-user-1', created.id);
    expect(failed?.status).toBe('failed');
    expect(failed?.failure_envelope?.failed_step_order).toBe(2);
    expect((failed?.checkpoints?.length ?? 0) >= 1).toBe(true);

    const failStep = await failEnv.DB.prepare(
      `SELECT id, failure_json FROM task_steps WHERE task_id = ? AND status = 'failed' LIMIT 1`,
    )
      .bind(created.id)
      .first<{ id: string; failure_json: string | null }>();
    expect(failStep?.failure_json).toBeTruthy();
    const envelope = JSON.parse(failStep!.failure_json!) as {
      candidate_worker_refs: string[];
      failed_worker_ref: string;
      completed_artifact_ids: string[];
      failed_step_order: number;
      error_code: string;
    };
    // Consumer payload must not leak raw model/provider/catalog ids.
    expect(JSON.stringify(envelope)).not.toMatch(
      /seedream|runware|deepseek|openrouter|graphic_designer\.|image_extender\./i,
    );
    expect(envelope).toMatchObject({
      error_code: expect.stringMatching(/PROVIDER_|TASK_|CONFIG_|CONTENT_/),
    });
    expect(envelope.error_code).not.toMatch(/RUNWARE|SEEDREAM|OPENROUTER/i);

    await failEnv.DB.prepare(`UPDATE task_steps SET failure_json = ? WHERE id = ?`)
      .bind(
        JSON.stringify({
          ...envelope,
          candidate_worker_refs: [envelope.failed_worker_ref, altGenRef],
        }),
        failStep!.id,
      )
      .run();

    env = createTestEnv(db, { RUNWARE_API_KEY: 'test-runware-key' });
    (env as { ASSETS: typeof failEnv.ASSETS }).ASSETS = failEnv.ASSETS;
    getInlineTaskQueue().setHandler(async (message) => {
      await processTaskQueueMessage(message, env);
    });

    const replanned = await replanRemainingFromFailedTask(env, 'test-user-1', created.id, {
      approval: true,
      replacement_worker_ref: altGenRef,
      text: 'frog illustrated pdf',
    });
    expect(replanned.swapped_worker_ref).toBe(altGenRef);
    expect(replanned.swapped_worker_ref).not.toBe(envelope.failed_worker_ref);
    expect(replanned.preserved_artifact_ids.length).toBeGreaterThanOrEqual(1);
    expect(
      envelope.completed_artifact_ids.every((id) =>
        replanned.preserved_artifact_ids.includes(id),
      ),
    ).toBe(true);
    expect(replanned.quote_id).toBeTruthy();
    expect(replanned.quote_id).not.toBe(quote.id);

    // Remainder snapshot must run the swapped worker at the failed step order.
    const newQuote = await env.DB.prepare(
      `SELECT route_snapshot_json FROM quotes WHERE id = ? LIMIT 1`,
    )
      .bind(replanned.quote_id)
      .first<{ route_snapshot_json: string }>();
    const snap = JSON.parse(newQuote!.route_snapshot_json) as {
      step_plans: Array<{ step_order: number; worker_ref?: string; worker_id?: string }>;
      resume?: { preserved_artifact_ids?: string[]; replacement_worker_ref?: string };
    };
    const swappedPlan = snap.step_plans.find((p) => p.step_order === 2);
    expect(swappedPlan?.worker_ref).toBe(altGenRef);
    expect(snap.resume?.replacement_worker_ref).toBe(altGenRef);
  });
});

describe('review: illustrated PDF embed XObject', () => {
  it('markdown + png → pdf contains image xobject', async () => {
    const png = await encodePngRgba({
      width: 32,
      height: 32,
      rgba: Uint8Array.from({ length: 32 * 32 * 4 }, (_, i) => (i % 4 === 3 ? 255 : 40)),
    });
    const outcome = await defaultSkillRunner.run({
      skill_id: 'skill.document.assemble',
      input: {
        markdown: '# Frog\n\nSurvival notes.',
        images: [
          {
            artifact_id: 'img1',
            mime: 'image/png',
            placement: { after_block: 0 },
            alt: 'frog',
            bytes: png,
          },
        ],
      },
      config: { output_format: 'pdf', embed_images: true },
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.artifact?.mime).toBe('application/pdf');
    const bytes = outcome.artifact?.bytes as Uint8Array;
    const text = new TextDecoder('latin1').decode(bytes);
    expect(text).toMatch(/\/XObject|\/Image|Do\b/);
    // Sanity: text-only path still works
    const plain = assembleMarkdownToPdf('# plain');
    expect(new TextDecoder().decode(plain.slice(0, 4))).toBe('%PDF');
  });
});

describe('review: memory health half-open', () => {
  it('half-open after TTL then success clears circuit', async () => {
    let now = 1000;
    const health = createMemoryProviderHealth({
      openThreshold: 1,
      ttlMs: 100,
      now: () => now,
    });
    const key = {
      provider: 'runware',
      model_id: 'm1',
      execution_region: 'r1',
    };
    await health.recordFailure({ ...key, kind: 'timeout' });
    expect(await health.isCircuitOpen(key)).toBe(true);
    now += 200;
    expect(await health.isCircuitOpen(key)).toBe(false); // probe
    await health.recordSuccess(key);
    expect(await health.isCircuitOpen(key)).toBe(false);
  });
});
