import { describe, expect, it } from 'vitest';
import { loadSeedCatalog } from '../catalog/seed';
import { opaqueWorkerRef } from '../catalog/projection';
import {
  buildDeterministicPdfCrewPlan,
  buildDeterministicT2iCrewPlan,
  buildDeterministicTextCrewPlan,
  isNeverAutoPickTextWorker,
  pickGenerativeStillDesigner,
  pickIllustratedDesigner,
  pickPreferredOfficialDefault,
  pickQualityInspector,
  pickResearcher,
  pickTextAuthor,
  preferOfficialDefaultRank,
} from './deterministic-draft';
import { compileSemanticSkeleton } from './modality-compiler';
import { emptyBrief, normalizeConfirmedBrief } from './session-brief';
import type { PlannerWorkerContext } from './types';

function ctx(
  partial: Partial<PlannerWorkerContext> & { worker_ref: string; role_title: string },
): PlannerWorkerContext {
  return {
    abilities: {},
    search_tags: ['planning:use-for-drafting', 'writing'],
    ...partial,
  };
}

describe('preferOfficialDefault', () => {
  it('ranks glm-4.7-flash + asia_safe + workers-ai p1 first', () => {
    const glm = ctx({
      worker_ref: 'wkr_glm',
      role_title: '中級文員',
      logical_model_id: 'glm-4.7-flash',
      asia_safe: true,
      workers_ai_priority_1: true,
      estimated_credits: 0.06,
      catalog_index: 10,
    });
    const deepseek = ctx({
      worker_ref: 'wkr_ds',
      role_title: '中級文員',
      logical_model_id: 'deepseek-v4-flash',
      asia_safe: true,
      workers_ai_priority_1: false,
      estimated_credits: 0.1,
      catalog_index: 1,
    });
    const gemini = ctx({
      worker_ref: 'wkr_gem',
      role_title: '中級文員',
      logical_model_id: 'gemini-3.5-flash-lite',
      asia_safe: false,
      workers_ai_priority_1: false,
      estimated_credits: 0.3,
      catalog_index: 0,
    });
    expect(pickPreferredOfficialDefault([gemini, deepseek, glm])?.worker_ref).toBe('wkr_glm');
    expect(preferOfficialDefaultRank(glm)[0]).toBe(0);
    expect(isNeverAutoPickTextWorker(gemini)).toBe(true);
  });

  it('pickTextAuthor skips gemini when glm is available', () => {
    const allowlist = [
      ctx({
        worker_ref: 'wkr_gem',
        role_title: '中級文員',
        logical_model_id: 'gemini-3.5-flash-lite',
        asia_safe: false,
        catalog_index: 0,
      }),
      ctx({
        worker_ref: 'wkr_glm',
        role_title: '中級文員',
        logical_model_id: 'glm-4.7-flash',
        asia_safe: true,
        workers_ai_priority_1: true,
        catalog_index: 5,
      }),
    ];
    expect(pickTextAuthor(allowlist)?.worker_ref).toBe('wkr_glm');
  });

  it('pickResearcher prefers glm over deepseek', () => {
    const allowlist = [
      ctx({
        worker_ref: 'wkr_rs_ds',
        role_title: '初級研究員',
        search_tags: ['planning:use-for-research', 'research'],
        logical_model_id: 'deepseek-v4-flash',
        asia_safe: true,
        catalog_index: 0,
      }),
      ctx({
        worker_ref: 'wkr_rs_glm',
        role_title: '初級研究員',
        search_tags: ['planning:use-for-research', 'research'],
        logical_model_id: 'glm-4.7-flash',
        asia_safe: true,
        workers_ai_priority_1: true,
        catalog_index: 3,
      }),
    ];
    expect(pickResearcher(allowlist)?.worker_ref).toBe('wkr_rs_glm');
  });

  it('pickQualityInspector prefers glm QI', () => {
    const allowlist = [
      ctx({
        worker_ref: 'wkr_qi_ds',
        role_title: '質檢',
        search_tags: ['planning:use-for-validation', 'qa'],
        logical_model_id: 'deepseek-v4-flash',
        asia_safe: true,
        catalog_index: 0,
      }),
      ctx({
        worker_ref: 'wkr_qi_glm',
        role_title: '質檢',
        search_tags: ['planning:use-for-validation', 'qa'],
        logical_model_id: 'glm-4.7-flash',
        asia_safe: true,
        workers_ai_priority_1: true,
        catalog_index: 2,
      }),
    ];
    expect(pickQualityInspector(allowlist)?.worker_ref).toBe('wkr_qi_glm');
  });
});

async function catalogTextAllowlist(): Promise<{
  allowlist: PlannerWorkerContext[];
  glmWriter: string;
  glmResearcher: string;
  assembler: string;
}> {
  const catalog = loadSeedCatalog();
  const ids = [
    'writer.mid.gemini-3.5-flash-lite',
    'writer.mid.deepseek-v4-flash',
    'writer.mid.glm-4.7-flash',
    'researcher.junior.deepseek-v4-flash',
    'researcher.junior.glm-4.7-flash',
    'document_assembler.utility.local',
  ];
  const allowlist: PlannerWorkerContext[] = [];
  for (const [catalog_index, id] of ids.entries()) {
    const w = catalog.workers.find((x) => x.id === id);
    expect(w, id).toBeTruthy();
    allowlist.push({
      worker_ref: await opaqueWorkerRef(id),
      role_title: w!.role_title || w!.display_name || id,
      tier: w!.tier,
      search_tags: w!.search_tags,
      input_modalities: w!.input_modalities,
      output_modalities: w!.output_modalities,
      io_contract: w!.io_contract,
      abilities: (w!.abilities ?? {}) as PlannerWorkerContext['abilities'],
      logical_model_id: w!.logical_model_id ?? undefined,
      asia_safe: w!.geo_profile?.asia_safe === true,
      workers_ai_priority_1: (w!.bindings ?? []).some(
        (b) =>
          (b.provider || '').toLowerCase() === 'workers-ai' &&
          (typeof b.priority !== 'number' || b.priority === 1),
      ),
      catalog_index,
    });
  }
  return {
    allowlist,
    glmWriter: await opaqueWorkerRef('writer.mid.glm-4.7-flash'),
    glmResearcher: await opaqueWorkerRef('researcher.junior.glm-4.7-flash'),
    assembler: await opaqueWorkerRef('document_assembler.utility.local'),
  };
}

describe('preferOfficialDefault across families (catalog seed)', () => {
  it('compose_document research PDF picks glm researcher + writer', async () => {
    const { allowlist, glmWriter, glmResearcher, assembler } = await catalogTextAllowlist();
    const plan = buildDeterministicPdfCrewPlan(
      '主題：台北充電站\n風格：純文字\n篇幅：短\nOutput: pdf',
      allowlist,
      {
        brief: {
          ...emptyBrief(),
          goals: { ...emptyBrief().goals, research: true, document: true, text: true },
          content_topic: '台北充電站',
          style_media: '純文字',
          scale: '短',
          deliverable: 'pdf',
          deliverables: ['pdf'],
          constraints: { format: 'pdf' },
        },
      },
    );
    expect(plan?.steps.map((s) => s.worker_ref)).toEqual([
      glmResearcher,
      glmWriter,
      assembler,
    ]);
  });

  it('compose_text research markdown also picks glm researcher + writer', async () => {
    const { allowlist, glmWriter, glmResearcher } = await catalogTextAllowlist();
    const brief = {
      ...emptyBrief(),
      goals: { ...emptyBrief().goals, research: true, text: true },
      content_topic: '台北充電站',
      research_kind: 'market',
      scale: '短',
      deliverable: 'markdown',
      deliverables: ['markdown'],
      confirmed: true,
    };
    const plan = buildDeterministicTextCrewPlan('主題：台北充電站', allowlist, { brief });
    expect(plan?.steps.map((s) => s.worker_ref)).toEqual([glmResearcher, glmWriter]);

    const compiled = compileSemanticSkeleton(normalizeConfirmedBrief(brief), allowlist);
    expect(compiled.kind).toBe('skeleton');
    if (compiled.kind !== 'skeleton') return;
    expect(compiled.plan.steps.map((s) => s.worker_ref)).toEqual([glmResearcher, glmWriter]);
  });

  it('generate_still prefers flux still; illustrated PDF prefers sheet packer', async () => {
    const catalog = loadSeedCatalog();
    const ids = [
      'graphic_designer.junior.seedream-5.0-lite',
      'graphic_designer.junior.flux-1-schnell',
      'doc_image_assistant.junior.flux-1-schnell-sheet',
      'writer.mid.glm-4.7-flash',
      'document_assembler.utility.local',
    ];
    const allowlist: PlannerWorkerContext[] = [];
    for (const [catalog_index, id] of ids.entries()) {
      const w = catalog.workers.find((x) => x.id === id);
      expect(w, id).toBeTruthy();
      allowlist.push({
        worker_ref: await opaqueWorkerRef(id),
        role_title: w!.role_title || w!.display_name || id,
        tier: w!.tier,
        search_tags: w!.search_tags,
        input_modalities: w!.input_modalities,
        output_modalities: w!.output_modalities,
        io_contract: w!.io_contract,
        abilities: (w!.abilities ?? {}) as PlannerWorkerContext['abilities'],
        logical_model_id: w!.logical_model_id ?? undefined,
        asia_safe: w!.geo_profile?.asia_safe === true,
        workers_ai_priority_1: (w!.bindings ?? []).some(
          (b) =>
            (b.provider || '').toLowerCase() === 'workers-ai' &&
            (typeof b.priority !== 'number' || b.priority === 1),
        ),
        catalog_index,
        estimated_credits:
          (w!.bindings ?? []).find((b) => b.priority === 1)?.cost_basis_usd ?? null,
      });
    }
    const fluxRef = await opaqueWorkerRef('graphic_designer.junior.flux-1-schnell');
    const sheetRef = await opaqueWorkerRef('doc_image_assistant.junior.flux-1-schnell-sheet');
    expect(pickGenerativeStillDesigner(allowlist)?.worker_ref).toBe(fluxRef);
    expect(pickIllustratedDesigner(allowlist)?.worker_ref).toBe(sheetRef);

    const still = buildDeterministicT2iCrewPlan('畫一張藍色山脈壁紙', allowlist);
    expect(still?.steps.map((s) => s.worker_ref)).toEqual([fluxRef]);

    const illustrated = buildDeterministicPdfCrewPlan(
      'Deliverable: pdf\nContent/topic: 產品手冊\nStyle/media: 需要插圖\nScale: 2000 字',
      allowlist,
      { includeIllustrations: true },
    );
    expect(illustrated?.steps.map((s) => s.expected_output)).toEqual(['text', 'image', 'pdf']);
    expect(illustrated?.steps[1]?.worker_ref).toBe(sheetRef);
  });
});
