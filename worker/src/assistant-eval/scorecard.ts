/** Scorecard for Assistant official-tools eval — comparable across runs. */

export type CaseScore = {
  case_id: string;
  label: string;
  passed: number;
  total: number;
  pass_rate: number;
  checks: Record<string, boolean>;
  notes: string[];
};

export type EvalScorecard = {
  suite: 'assistant-official-tools';
  generated_at: string;
  case_count: number;
  cases_fully_passed: number;
  check_pass_rate: number;
  cases: CaseScore[];
  failure_taxonomy: Record<string, number>;
  /** Baseline claim: evidence only — do not assert model intelligence. */
  disclaimer: string;
};

export function buildScorecard(cases: CaseScore[]): EvalScorecard {
  const totalChecks = cases.reduce((a, c) => a + c.total, 0);
  const passedChecks = cases.reduce((a, c) => a + c.passed, 0);
  const failure_taxonomy: Record<string, number> = {};
  for (const c of cases) {
    for (const [k, v] of Object.entries(c.checks)) {
      if (!v) failure_taxonomy[k] = (failure_taxonomy[k] ?? 0) + 1;
    }
  }
  return {
    suite: 'assistant-official-tools',
    generated_at: new Date().toISOString(),
    case_count: cases.length,
    cases_fully_passed: cases.filter((c) => c.passed === c.total).length,
    check_pass_rate: totalChecks === 0 ? 0 : passedChecks / totalChecks,
    cases,
    failure_taxonomy,
    disclaimer:
      'deterministic production-path regression baseline — evidence of tool/plan contracts only; not an AI-intelligence score',
  };
}

export function formatScorecardMarkdown(card: EvalScorecard): string {
  const lines = [
    `# Assistant Official-Tools Eval`,
    ``,
    `- Kind: **deterministic production-path regression baseline**`,
    `- Generated: ${card.generated_at}`,
    `- Cases fully passed: **${card.cases_fully_passed}/${card.case_count}**`,
    `- Check pass rate: **${(card.check_pass_rate * 100).toFixed(1)}%**`,
    `- ${card.disclaimer}`,
    ``,
    `| Case | Pass | Rate | Failed checks |`,
    `|---|---|---|---|`,
  ];
  for (const c of card.cases) {
    const failed = Object.entries(c.checks)
      .filter(([, v]) => !v)
      .map(([k]) => k)
      .join(', ');
    lines.push(
      `| ${c.case_id} | ${c.passed}/${c.total} | ${(c.pass_rate * 100).toFixed(0)}% | ${failed || '—'} |`,
    );
  }
  if (Object.keys(card.failure_taxonomy).length) {
    lines.push(``, `## Failure taxonomy`, ``);
    for (const [k, n] of Object.entries(card.failure_taxonomy)) {
      lines.push(`- \`${k}\`: ${n}`);
    }
  }
  lines.push('');
  return lines.join('\n');
}
