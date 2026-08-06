import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  allGatesPass,
  validateDocxSemantics,
  validateMp4Semantics,
  validateImageSemantics,
  validateTextPackSemantics,
} from './semantic-quality-gates';

const root = join(import.meta.dirname, '../../..');

describe('semantic quality gates', () => {
  it('passes proposal sample.docx body/heading gates', () => {
    const bytes = readFileSync(join(root, 'design/official-crews/structured-pdf-studio/sample.docx'));
    const results = validateDocxSemantics(bytes, {
      requiredPhrases: ['Pulse Desk', 'Northwind Analytics', 'Market Opportunity'],
      minChars: 800,
      minHeadings: 3,
      requireTable: false,
      requireImage: false,
    });
    expect(allGatesPass(results)).toBe(true);
  });

  it('fails table claim when DOCX has no w:tbl', () => {
    const bytes = readFileSync(join(root, 'design/official-crews/structured-pdf-studio/sample.docx'));
    const results = validateDocxSemantics(bytes, { requireTable: true });
    expect(results.some((r) => r.gate_id === 'DOCX-S4-table' && !r.ok)).toBe(true);
  });

  it('passes idea-to-video MP4 ftyp gate', () => {
    const bytes = readFileSync(
      join(root, 'apps/web/public/crew-samples/idea-to-video-concept.mp4'),
    );
    expect(allGatesPass(validateMp4Semantics(bytes))).toBe(true);
  });

  it('passes brand key visual image gate', () => {
    const bytes = readFileSync(join(root, 'apps/web/public/crew-samples/brand-visual-key.png'));
    expect(allGatesPass(validateImageSemantics(bytes))).toBe(true);
  });

  it('rejects knowledge brief without honesty disclosure', () => {
    const bad = validateTextPackSemantics('Market overview without sources.', {
      requiredSections: ['not live search', 'limitations'],
      forbiddenClaims: [/live web search/i],
      minChars: 20,
    });
    expect(allGatesPass(bad)).toBe(false);
  });
});
