import { describe, expect, it } from 'vitest';
import {
  buildCrewInputQuestion,
  resolveCrewDetailBackTarget,
} from './crewChatLaunch';

describe('resolveCrewDetailBackTarget', () => {
  it('returns to the explicit Markets origin carried by a card title link', () => {
    expect(resolveCrewDetailBackTarget('PUSH', '/app/markets')).toBe('/app/markets');
  });

  it('uses browser history for another in-app push without a Markets origin', () => {
    expect(resolveCrewDetailBackTarget('PUSH')).toBe(-1);
  });

  it('falls back to Markets for a direct or restored deep link', () => {
    expect(resolveCrewDetailBackTarget('POP')).toBe('/app/markets');
  });
});

describe('buildCrewInputQuestion', () => {
  it.each([
    ['en', 'Photo', 'Please provide the Photo'],
    ['zh-TW', '照片', '請提供照片'],
    ['zh-CN', '照片', '请提供照片'],
  ] as const)('asks for the selected Crew input in %s', (locale, inputLabel, expected) => {
    expect(
      buildCrewInputQuestion(locale, {
        title: 'Snow Scene Short',
        inputLabel,
      }),
    ).toContain(expected);
  });

  it('uses a general brief fallback without snow-specific assumptions', () => {
    const question = buildCrewInputQuestion('en', {
      title: 'Custom Crew',
      inputLabel: '',
    });

    expect(question).toContain('goal, source material, and preferences');
    expect(question.toLowerCase()).not.toContain('snow');
  });
});
