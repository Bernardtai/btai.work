/**
 * P0-4 / P1-7: scripted fixtures are exact keys only — no startsWith fuzzy.
 * Synonym robustness must not rely on fixture Map hits.
 */
import { describe, expect, it } from 'vitest';
import { createScriptedPlanner, multilingualIllustratedPdfBrief } from './scripted-planner';
import { intentBriefToSessionBrief } from './intent-brief';

describe('scripted fixture exact-key contract', () => {
  const brief = multilingualIllustratedPdfBrief('Cafe weekend', '2 pages');
  const fixtures = [
    {
      fixture_key: 'e2e.pdf.illustrated.zh-TW',
      userText: '__FIXTURE__:e2e.pdf.illustrated.zh-TW',
      brief,
    },
  ];

  it('matches only exact fixture_key / userText — not prefix synonyms', async () => {
    const planner = createScriptedPlanner({ fixtures });
    const miss = await planner.runTurn({
      userText: '請幫我做一份含插圖的繁中推廣計劃 PDF，主題是社區咖啡店週末活動，約兩頁。',
      history: [],
    });
    // Without exact key, must NOT silently invent illustrated PDF brief from NL
    if (miss.kind === 'need_clarification' || miss.kind === 'no_match') {
      expect(miss.brief?.goals?.document ?? false).toBe(false);
    }

    const hit = await planner.runTurn({
      userText: '__FIXTURE__:e2e.pdf.illustrated.zh-TW',
      history: [],
    });
    expect(hit.kind).toBe('need_clarification');
    if (hit.kind === 'need_clarification') {
      expect(hit.brief?.goals?.document).toBe(true);
      expect(hit.brief?.goals?.image).toBe(true);
    }
  });

  it('draft still works from confirmed IntentBrief without fixture text match', async () => {
    const planner = createScriptedPlanner({
      fixedBrief: { ...brief, confirmation: { ready: true, confirmed: true } },
    });
    const result = await planner.draftCrew({
      requirementSummary: brief.goal,
      history: [],
      workerAllowlist: [
        {
          worker_ref: 'wkr_writer',
          role_title: 'Writer',
          abilities: {},
          search_tags: ['planning:use-for-drafting', 'writing'],
          input_modalities: ['text'],
          output_modalities: ['text'],
          io_contract: { output_mimes: ['text/markdown'] },
        },
        {
          worker_ref: 'wkr_designer',
          role_title: 'Designer',
          abilities: {},
          search_tags: ['planning:use-for-still-art', 't2i', 'illustration'],
          input_modalities: ['text'],
          output_modalities: ['image'],
          io_contract: { output_mimes: ['image/png'] },
        },
        {
          worker_ref: 'wkr_assembler',
          role_title: 'Assembler',
          abilities: {},
          search_tags: ['planning:use-for-document-packaging'],
          output_modalities: ['document'],
          io_contract: { output_mimes: ['application/pdf'] },
        },
      ],
      confirmedBrief: { ...intentBriefToSessionBrief(brief), confirmed: true },
    });
    expect(result.kind).toBe('crew_plan');
  });
});
