import { describe, expect, it } from 'vitest';
import {
  OFFICIAL_CREW_EXAMPLE_IDS,
  OFFICIAL_CREW_EXAMPLES,
  featuredOfficialCrewExamples,
} from './officialCrewExamples';

describe('official crew example prompts', () => {
  it('covers all 12 official markets crews', () => {
    expect(OFFICIAL_CREW_EXAMPLE_IDS).toHaveLength(12);
    expect(new Set(OFFICIAL_CREW_EXAMPLES.map((item) => item.id))).toEqual(
      new Set(OFFICIAL_CREW_EXAMPLE_IDS),
    );
  });

  it('has reusable zh-TW and English prompts', () => {
    for (const item of OFFICIAL_CREW_EXAMPLES) {
      expect(item.prompt['zh-TW'].length).toBeGreaterThan(24);
      expect(item.prompt.en.length).toBeGreaterThan(24);
      expect(item.prompt['zh-TW']).not.toMatch(/openrouter|gemini|@cf\//i);
    }
  });

  it('exposes featured chips for the home prompt', () => {
    expect(featuredOfficialCrewExamples().length).toBeGreaterThanOrEqual(4);
  });
});
