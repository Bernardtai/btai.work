import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HomePage } from '../../pages/HomePage';
import { __setChatSessionsForTest } from '../chat/chatSessions';

const isDesktopMock = vi.fn(() => true);

vi.mock('../../hooks/useIsDesktop', () => ({
  useIsDesktop: () => isDesktopMock(),
}));

vi.mock('../../hooks/useLocale', () => ({
  useLocale: () => 'en',
}));

vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ session: null }),
}));

vi.mock('../../hooks/useBootstrap', () => ({
  useBootstrap: () => ({
    snapshot: null,
    loading: false,
    refresh: vi.fn(),
  }),
}));

vi.mock('./TaskPromptCard', () => ({
  TaskPromptCard: () => createElement('div', { 'data-testid': 'task-prompt-card' }, 'prompt'),
}));

vi.mock('./OfficialCrewReference', () => ({
  OfficialCrewReference: () =>
    createElement('div', { 'data-testid': 'home-crew-reference' }, 'examples'),
}));

vi.mock('react-router-dom', () => ({
  useLocation: () => ({ pathname: '/app' }),
  useNavigate: () => vi.fn(),
  Link: ({ children, to, ...props }: { children?: React.ReactNode; to: string }) =>
    createElement('a', { href: to, ...props }, children),
}));

vi.mock('../chat/chatSessions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../chat/chatSessions')>();
  return {
    ...actual,
    hydrateChatSessionsFromApi: vi.fn().mockResolvedValue(true),
  };
});

vi.mock('../../lib/catalogCrews', () => ({
  resolveCatalogCrews: vi.fn().mockResolvedValue({ crews: [] }),
}));

describe('HomePage responsive sections', () => {
  beforeEach(() => {
    __setChatSessionsForTest([]);
    isDesktopMock.mockReturnValue(true);
  });

  afterEach(() => {
    __setChatSessionsForTest([]);
  });

  it('desktop snaps chat/recent and free-scrolls showcase', () => {
    isDesktopMock.mockReturnValue(true);
    const html = renderToStaticMarkup(createElement(HomePage));
    expect(html).toContain('app-home--snap');
    expect(html).toContain('app-home--desktop');
    expect(html).toContain('data-testid="home-page"');
    expect(html).toContain('data-testid="home-section-chat"');
    expect(html).toContain('app-home-section--snap');
    expect(html).toContain('data-testid="home-section-recent"');
    expect(html).toContain('data-testid="home-section-reference"');
    expect(html).toContain('app-home-section--free');
    expect(html).toContain('data-testid="task-prompt-card"');
    expect(html).toContain('data-testid="home-recent-work"');
    expect(html).toContain('data-testid="home-crew-reference"');
    expect(html).toContain('data-testid="home-showcase"');
  });

  it('mobile renders chat + recent snap sections only', () => {
    isDesktopMock.mockReturnValue(false);
    const html = renderToStaticMarkup(createElement(HomePage));
    expect(html).toContain('app-home--snap');
    expect(html).toContain('app-home--mobile');
    expect(html).toContain('data-testid="home-section-chat"');
    expect(html).toContain('data-testid="home-section-recent"');
    expect(html).toContain('data-testid="home-recent-work"');
    expect(html).toContain('data-testid="home-section-reference"');
    expect(html).toContain('data-testid="home-crew-reference"');
    expect(html).not.toContain('data-testid="home-showcase"');
  });
});
