import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CrewBuildSkeleton } from './CrewBuildSkeleton';

describe('CrewBuildSkeleton', () => {
  it.each([
    ['en' as const, 'Arranging Crew plan', 'Arranging Crew'],
    ['zh-TW' as const, '正在安排 Crew 計畫', '正在安排 Crew'],
    ['zh-CN' as const, '正在安排 Crew 计划', '正在安排 Crew'],
  ])('renders busy state in %s', (locale, busyLabel, buildingLabel) => {
    const html = renderToStaticMarkup(
      createElement(CrewBuildSkeleton, { locale, stepCount: 3 }),
    );
    expect(html).toContain('data-testid="crew-build-skeleton"');
    expect(html).toContain(`aria-label="${busyLabel}"`);
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain(buildingLabel);
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toMatch(/deepseek|openrouter|runware|provider|Credits/i);
  });

  it('renders three worker row placeholders by default', () => {
    const html = renderToStaticMarkup(
      createElement(CrewBuildSkeleton, { locale: 'en', stepCount: 3 }),
    );
    expect(html.match(/ref-crew-build-skeleton-row/g)?.length).toBe(3);
  });
});
