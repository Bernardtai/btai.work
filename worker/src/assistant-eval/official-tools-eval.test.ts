import { describe, expect, it } from 'vitest';
import {
  OFFICIAL_TOOLS_EVAL_CASES,
  resolveOfficialCrewForIntent,
  runOfficialToolsEval,
  formatScorecardMarkdown,
} from './index';
import { resolveOfficialCrewForIntent as plannerResolve } from '../planner/official-crew-resolver';

describe('assistant official-tools eval harness', () => {
  it('covers required case ids', () => {
    const ids = OFFICIAL_TOOLS_EVAL_CASES.map((c) => c.id).sort();
    expect(ids).toEqual(
      [
        'doc_intelligence',
        'idea_video',
        'knowledge',
        'mux',
        'no_match',
        'photo',
        'proposal',
        'snow',
        'wallpaper',
      ].sort(),
    );
  });

  it('uses production planner resolver (same symbol)', () => {
    expect(resolveOfficialCrewForIntent).toBe(plannerResolve);
    const proposal = OFFICIAL_TOOLS_EVAL_CASES.find((c) => c.id === 'proposal')!;
    expect(resolveOfficialCrewForIntent(proposal.intent)).toMatchObject({
      kind: 'match',
      crew_id: 'official.structured-pdf-studio',
    });
    const none = OFFICIAL_TOOLS_EVAL_CASES.find((c) => c.id === 'no_match')!;
    expect(resolveOfficialCrewForIntent(none.intent).kind).toBe('no_match');
  });

  it('runs deterministic production-path baseline (report actual score; not intelligence claim)', async () => {
    const card = await runOfficialToolsEval();
    // eslint-disable-next-line no-console
    console.log(formatScorecardMarkdown(card));
    expect(card.case_count).toBe(9);
    expect(card.disclaimer).toMatch(/production-path regression baseline/i);
    expect(card.disclaimer).not.toMatch(/intelligence score of the model|became smarter/i);
    // Honest baseline — do not require 100%; require suite runs and select_crew mostly works
    expect(card.cases.every((c) => c.total > 0)).toBe(true);
    const selectPass = card.cases.filter((c) => c.checks.select_crew).length;
    expect(selectPass).toBeGreaterThanOrEqual(7);
  });
});
