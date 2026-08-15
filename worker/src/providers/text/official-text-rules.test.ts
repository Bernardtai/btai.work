import { describe, expect, it } from 'vitest';
import { withOfficialTextGuardrails, withDocumentIrGuardrails } from './official-text-rules';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

describe('official text guardrails', () => {
  it('appends zh-TW and no-provider-leak rules to system prompts', () => {
    const wrapped = withOfficialTextGuardrails('Write a brief.');
    expect(wrapped).toContain('Write a brief.');
    expect(wrapped).toContain('Traditional Chinese');
    expect(wrapped).toMatch(/OpenRouter|Workers AI|Gemini/);
    expect(wrapped).toContain('Keep to the requested length');
    expect(wrapped).toContain('Never invent downloads');
  });

  it('proposal pipeline prompt no longer invents fictional numbers', () => {
    const src = readFileSync(join(__dirname, '../proposal-pipeline.ts'), 'utf8');
    expect(src).not.toMatch(/Invent plausible/);
    expect(src).toContain('withDocumentIrGuardrails');
  });

  it('DocumentIR guardrails include schema rules', () => {
    const wrapped = withDocumentIrGuardrails('Write IR.');
    expect(wrapped).toContain('DocumentIR');
    expect(wrapped).toContain('dropped');
  });
});
