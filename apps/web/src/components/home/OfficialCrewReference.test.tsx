import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { OfficialCrewReference } from './OfficialCrewReference';
import { OFFICIAL_CREW_EXAMPLE_IDS } from '../../lib/officialCrewExamples';

vi.mock('../../hooks/useLocale', () => ({
  useLocale: () => 'zh-TW',
}));

vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ session: null }),
}));

vi.mock('../showcase/ShowcaseToast', () => ({
  useShowcaseToast: () => ({ toast: vi.fn() }),
}));

vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
  Link: ({ children, to, ...props }: { children?: React.ReactNode; to: string }) =>
    createElement('a', { href: to, ...props }, children),
}));

describe('OfficialCrewReference', () => {
  it('renders all 12 official crew example cards with prompts', () => {
    const html = renderToStaticMarkup(createElement(OfficialCrewReference));
    expect(html).toContain('data-testid="home-crew-reference"');
    expect(OFFICIAL_CREW_EXAMPLE_IDS).toHaveLength(12);
    for (const id of OFFICIAL_CREW_EXAMPLE_IDS) {
      expect(html).toContain(`data-testid="home-crew-ref-${id}"`);
    }
    expect(html).toContain('Harbor Loom');
    expect(html).toContain('品管潤稿 Brief 包');
  });
});
