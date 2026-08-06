import {
  maybeDeterministicDraftOverride,
  wantsI2iStyleTransform,
  wantsI2vDeliverable,
  wantsT2iDeliverable,
} from './test-fixtures/keyword-intent';
import { describe, expect, it } from 'vitest';
import { loadSeedCatalog } from '../catalog/seed';
import { opaqueWorkerRef } from '../catalog/projection';
import {
  allowlistHasImageWorker,
  allowlistHasPdfAssembler,
  buildDeterministicI2iCrewPlan,
  buildDeterministicPdfCrewPlan,
  buildDeterministicT2iCrewPlan,
  isGenerativeImageDesigner,
  isImageEditorWorker,
  isPdfAssembler,
  isTextAuthor,
} from './deterministic-draft';
import type { PlannerWorkerContext } from './types';

async function imageAllowlist(): Promise<PlannerWorkerContext[]> {
  const catalog = loadSeedCatalog();
  const designer = catalog.workers.find((w) => w.id === 'graphic_designer.junior.seedream-5.0-lite');
  expect(designer?.runtime_ready).toBe(true);
  const ref = await opaqueWorkerRef(designer!.id);
  return [
    {
      worker_ref: ref,
      role_title: designer!.role_title ?? 'Junior Designer',
      tier: designer!.tier,
      specialties: designer!.specialties,
      search_tags: designer!.search_tags,
      input_modalities: designer!.input_modalities,
      output_modalities: designer!.output_modalities,
      abilities: designer!.abilities as PlannerWorkerContext['abilities'] },
  ];
}

async function i2iAllowlist(): Promise<PlannerWorkerContext[]> {
  const catalog = loadSeedCatalog();
  const editor = catalog.workers.find((w) => w.id === 'image_editor.mid.riverflow-2.0-fast');
  expect(editor?.runtime_ready).toBe(true);
  expect(isImageEditorWorker({
    worker_ref: 'x',
    role_title: editor!.role_title ?? 'Mid Designer',
    tier: editor!.tier,
    search_tags: editor!.search_tags,
    input_modalities: editor!.input_modalities,
    output_modalities: editor!.output_modalities,
    abilities: (editor!.abilities ?? {}) as PlannerWorkerContext['abilities'] })).toBe(true);
  return [
    {
      worker_ref: await opaqueWorkerRef(editor!.id),
      role_title: editor!.role_title ?? 'Mid Designer',
      tier: editor!.tier,
      search_tags: editor!.search_tags,
      input_modalities: editor!.input_modalities,
      output_modalities: editor!.output_modalities,
      abilities: (editor!.abilities ?? {}) as PlannerWorkerContext['abilities'] },
  ];
}

async function pdfAllowlist(): Promise<PlannerWorkerContext[]> {
  const catalog = loadSeedCatalog();
  const out: PlannerWorkerContext[] = [];
  for (const id of [
    'writer.mid.gemini-3.5-flash-lite',
    'document_assembler.utility.local',
    'graphic_designer.junior.seedream-5.0-lite',
  ]) {
    const w = catalog.workers.find((x) => x.id === id);
    expect(w).toBeTruthy();
    out.push({
      worker_ref: await opaqueWorkerRef(w!.id),
      role_title: w!.role_title || w!.display_name || w!.id,
      tier: w!.tier,
      search_tags: w!.search_tags,
      input_modalities: w!.input_modalities,
      output_modalities: w!.output_modalities,
      io_contract: w!.io_contract,
      abilities: (w!.abilities ?? {}) as PlannerWorkerContext['abilities'] });
  }
  return out;
}

describe('deterministic T2I draft', () => {
  it('detects wallpaper / still-image intents and not I2V', () => {
    const wallpaper = '水墨武侠风关羽张飞打斗壁纸';
    expect(wantsT2iDeliverable(wallpaper)).toBe(true);
    expect(wantsI2vDeliverable(wallpaper)).toBe(false);

    expect(wantsT2iDeliverable('Generate a wallpaper of Guan Yu vs Zhang Fei')).toBe(true);
    expect(wantsT2iDeliverable('Create a short video: shark attacking the boat')).toBe(false);
    expect(wantsI2vDeliverable('Create a short video: shark attacking the boat')).toBe(true);
  });

  it('detects I2I style-transform and prefers editor over T2I', async () => {
    expect(wantsI2iStyleTransform('把這張照片轉成水彩風格')).toBe(true);
    expect(wantsT2iDeliverable('把這張照片轉成水彩風格')).toBe(false);

    const allowlist = await i2iAllowlist();
    const plan = buildDeterministicI2iCrewPlan('把這張照片轉成水彩風格', allowlist);
    expect(plan).toBeTruthy();
    expect(plan!.steps).toHaveLength(1);
    expect(plan!.steps[0]!.expected_input).toBe('image');
    expect(plan!.steps[0]!.expected_output).toBe('image');

    const overridden = maybeDeterministicDraftOverride(
      '把這張照片轉成水彩風格',
      allowlist,
      { kind: 'capability_gap', message: 'nope' },
    );
    expect(overridden.kind).toBe('crew_plan');
  });

  it('builds graphic_designer crew for wallpaper brief', async () => {
    const allowlist = await imageAllowlist();
    expect(allowlistHasImageWorker(allowlist)).toBe(true);

    const plan = buildDeterministicT2iCrewPlan('水墨武侠风关羽张飞打斗壁纸', allowlist);
    expect(plan).toBeTruthy();
    expect(plan!.steps).toHaveLength(1);
    expect(plan!.steps[0]!.expected_output).toBe('image');
    expect(plan!.steps[0]!.expected_input).toBe('text');
    expect(plan!.steps[0]!.worker_ref).toBe(allowlist[0]!.worker_ref);
  });

  it('accepts a true text-to-image generator but excludes converter and extender workers', async () => {
    const catalog = loadSeedCatalog();
    const contexts = await Promise.all(
      [
        'graphic_designer.junior.seedream-5.0-lite',
        'image_converter.utility.local',
        'image_extender.utility.runware',
      ].map(async (id) => {
        const worker = catalog.workers.find((entry) => entry.id === id)!;
        return {
          worker_ref: await opaqueWorkerRef(worker.id),
          role_title: worker.role_title || worker.display_name || worker.id,
          search_tags: worker.search_tags,
          input_modalities: worker.input_modalities,
          output_modalities: worker.output_modalities,
          io_contract: worker.io_contract,
          abilities: worker.abilities ?? {} };
      }),
    );

    expect(isGenerativeImageDesigner(contexts[0]!)).toBe(true);
    expect(isGenerativeImageDesigner(contexts[1]!)).toBe(false);
    expect(isGenerativeImageDesigner(contexts[2]!)).toBe(false);
  });

  it('overrides capability_gap with T2I plan when designer allowlisted', async () => {
    const allowlist = await imageAllowlist();
    const result = maybeDeterministicDraftOverride(
      '水墨武侠风关羽张飞打斗壁纸',
      allowlist,
      {
        kind: 'capability_gap',
        message: 'No SD/Midjourney-style image worker available.',
      },
    );
    expect(result.kind).toBe('crew_plan');
    if (result.kind !== 'crew_plan') return;
    expect(result.plan.steps[0]!.expected_output).toBe('image');
  });
});

describe('isPdfAssembler / writer clerk matching', () => {
  it('does not treat writer pdf-body tag as assembler', async () => {
    const allowlist = await pdfAllowlist();
    const writer = allowlist.find((w) => /文員|clerk|作家/i.test(w.role_title));
    const assembler = allowlist.find((w) => /組裝|assembl/i.test(w.role_title));
    expect(writer).toBeTruthy();
    expect(assembler).toBeTruthy();
    expect(writer!.search_tags?.some((t) => t === 'pdf-body')).toBe(true);
    expect(isPdfAssembler(writer!)).toBe(false);
    expect(isPdfAssembler(assembler!)).toBe(true);
    expect(allowlistHasPdfAssembler(allowlist)).toBe(true);
  });

  it('matches 中級文員 as text author', async () => {
    const allowlist = await pdfAllowlist();
    const writer = allowlist.find((w) => w.role_title.includes('文員'));
    expect(writer).toBeTruthy();
    expect(isTextAuthor(writer!)).toBe(true);
  });

  it('does not match quality inspector as text author', async () => {
    const catalog = loadSeedCatalog();
    const qa = catalog.workers.find((w) => w.id === 'quality_inspector.junior.deepseek-v4-flash')!;
    const ctx = {
      worker_ref: await opaqueWorkerRef(qa.id),
      role_title: qa.role_title!,
      search_tags: qa.search_tags,
      output_modalities: qa.output_modalities,
      abilities: {} };
    expect(isTextAuthor(ctx)).toBe(false);
  });

  it('PDF final step is real assembler with application/pdf mime path', async () => {
    const allowlist = await pdfAllowlist();
    const brief =
      'Deliverable: pdf\nContent/topic: btai.work 推廣計劃\nStyle/media: 文字為主，無需插圖\nScale: 約 1500 字';
    const plan = buildDeterministicPdfCrewPlan(brief, allowlist);
    expect(plan).toBeTruthy();
    expect(plan!.steps.length).toBe(2);
    const last = plan!.steps[plan!.steps.length - 1]!;
    expect(last.expected_output).toBe('pdf');
    expect(isPdfAssembler(allowlist.find((w) => w.worker_ref === last.worker_ref)!)).toBe(true);
    expect(plan!.steps[0]!.prompt).toMatch(/btai\.work|推廣|Markdown|markdown|主題/i);
    expect(plan!.steps[0]!.prompt).not.toMatch(/^為推廣／報告起草結構化 Markdown 正文（市場定位/);
  });

  it('illustrated PDF includes designer then assembler', async () => {
    const allowlist = await pdfAllowlist();
    const plan = buildDeterministicPdfCrewPlan(
      'Deliverable: pdf\nContent/topic: 產品手冊\nStyle/media: 需要插圖\nScale: 2000 字',
      allowlist,
      { includeIllustrations: true },
    );
    expect(plan).toBeTruthy();
    expect(plan!.steps.length).toBe(3);
    expect(plan!.steps[1]!.expected_output).toBe('image');
    expect(plan!.steps[2]!.expected_output).toBe('pdf');
    expect(plan!.steps[2]!.prompt).toMatch(/嵌入|embed/i);
    expect(plan!.steps[2]!.prompt).not.toMatch(/尚未内嵌|尚未內嵌|not embed|P0/i);
    expect(plan!.steps[2]!.config?.embed_images).toBe(true);
  });
});
