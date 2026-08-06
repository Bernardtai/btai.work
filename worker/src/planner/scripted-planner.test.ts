import { describe, expect, it } from 'vitest';
import {
  createScriptedPlanner,
  multilingualIllustratedPdfBrief,
} from './scripted-planner';
import type { PlannerWorkerContext } from './types';
import { intentBriefToSessionBrief } from './intent-brief';

function allowlist(): PlannerWorkerContext[] {
  return [
    {
      worker_ref: 'wkr_writer',
      role_title: '作家',
      abilities: {},
      search_tags: ['planning:use-for-drafting', 'writing', 'pdf-body'],
      input_modalities: ['text'],
      output_modalities: ['text'],
      io_contract: { input_mimes: ['text/plain'], output_mimes: ['text/markdown'] } },
    {
      worker_ref: 'wkr_designer',
      role_title: '平面設計師',
      abilities: {},
      search_tags: ['planning:use-for-still-art', 't2i', 'illustration'],
      input_modalities: ['text'],
      output_modalities: ['image'],
      io_contract: { output_mimes: ['image/png'] } },
    {
      worker_ref: 'wkr_assembler',
      role_title: '文件組裝員',
      abilities: {},
      search_tags: ['planning:use-for-document-packaging', 'assemble'],
      input_modalities: ['text', 'image'],
      output_modalities: ['document'],
      io_contract: { output_mimes: ['application/pdf'] } },
    {
      worker_ref: 'wkr_animator',
      role_title: '動畫師',
      abilities: {},
      search_tags: ['i2v'],
      input_modalities: ['image'],
      output_modalities: ['video'],
      io_contract: { output_mimes: ['video/mp4'] } },
  ];
}

describe('scripted IntentBrief contract (exact fixture keys — not multilingual robustness)', () => {
  const shared = multilingualIllustratedPdfBrief('Community cafe weekend', '2 pages');

  const prompts = [
    '請幫我做一份含插圖的繁中推廣計劃 PDF，主題是社區咖啡店週末活動，約兩頁。',
    'Please make an illustrated promo PDF about a community cafe weekend event, about two pages.',
    '唔該幫我整份有圖嘅推廣計劃 PDF，主題係社區咖啡店週末活動，大概兩頁。',
    'コミュニティカフェの週末イベントについて、挿絵付きのPDF企画書を2ページくらいで作ってください。',
  ];

  it('maps zh-TW / en / yue / ja prompts to the same IntentBrief shape via fixtures', async () => {
    const fixtures = prompts.map((userText) => ({ userText, brief: shared }));
    const planner = createScriptedPlanner({ fixtures });

    const briefs = [];
    for (const userText of prompts) {
      const turn = await planner.runTurn({ userText, history: [] });
      expect(turn.kind).toBe('need_clarification');
      if (turn.kind !== 'need_clarification') return;
      expect(turn.brief?.goals?.document).toBe(true);
      expect(turn.brief?.goals?.image).toBe(true);
      expect(turn.brief?.deliverable).toBe('pdf');
      briefs.push(turn.brief);
    }
    // Same typed capability shape across languages
    for (let i = 1; i < briefs.length; i += 1) {
      expect(briefs[i]!.goals).toEqual(briefs[0]!.goals);
      expect(briefs[i]!.deliverable).toEqual(briefs[0]!.deliverable);
    }
  });

  it('drafts writer→designer→assembler from IntentBrief goals (not keywords)', async () => {
    const confirmed = {
      ...intentBriefToSessionBrief(shared),
      confirmed: true };
    const planner = createScriptedPlanner({ fixedBrief: { ...shared, confirmation: { ready: true, confirmed: true } } });
    const result = await planner.draftCrew({
      requirementSummary: shared.goal,
      history: [],
      workerAllowlist: allowlist(),
      confirmedBrief: confirmed });
    expect(result.kind).toBe('crew_plan');
    if (result.kind !== 'crew_plan') return;
    expect(result.plan.steps.length).toBe(3);
    expect(result.plan.steps[0]!.worker_ref).toBe('wkr_writer');
    expect(result.plan.steps[1]!.worker_ref).toBe('wkr_designer');
    expect(result.plan.steps[2]!.worker_ref).toBe('wkr_assembler');
    expect(result.plan.steps[0]!.writes).toEqual(['step_1_output']);
    expect(result.plan.steps[1]!.reads).toContain('step_1_output');
    expect(result.plan.steps.every((s) => (s.prompt ?? '').includes('ACCEPTANCE:'))).toBe(true);
  });

  it('returns capability_gap when designer missing for illustrated PDF', async () => {
    const confirmed = { ...intentBriefToSessionBrief(shared), confirmed: true };
    const planner = createScriptedPlanner({
      fixedBrief: { ...shared, confirmation: { ready: true, confirmed: true } } });
    const result = await planner.draftCrew({
      requirementSummary: shared.goal,
      history: [],
      workerAllowlist: allowlist().filter((w) => w.worker_ref !== 'wkr_designer'),
      confirmedBrief: confirmed });
    expect(result.kind).toBe('capability_gap');
  });

  it('excludes circuit-open / unpublished workers from feasible plans', async () => {
    const planner = createScriptedPlanner({
      fixedBrief: { ...shared, confirmation: { ready: true, confirmed: true } } });
    // Empty allowlist simulates all workers gated out
    const result = await planner.draftCrew({
      requirementSummary: shared.goal,
      history: [],
      workerAllowlist: [],
      confirmedBrief: { ...intentBriefToSessionBrief(shared), confirmed: true } });
    expect(result.kind).toBe('capability_gap');
  });

  it('production adapter source must not call-style helpers', async () => {
    // Structural guard: scripted-planner module text should not import wants*
    const src = await import('node:fs').then((fs) =>
      fs.readFileSync(new URL('./scripted-planner.ts', import.meta.url), 'utf8'),
    );
    expect(src).not.toMatch(/wantsPdfDeliverable|wantsT2iDeliverable|wantsI2vDeliverable|wantsI2iStyleTransform/);
  });
});
