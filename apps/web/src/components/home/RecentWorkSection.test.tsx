import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RecentWorkSection } from './RecentWorkSection';
import { __setChatSessionsForTest, type ChatSession } from '../chat/chatSessions';

vi.mock('../../hooks/useLocale', () => ({
  useLocale: () => 'en',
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

function makeSession(id: string, title: string, updatedAt: string): ChatSession {
  return {
    id,
    title,
    creator: 'you',
    credits: '—',
    timeLabel: '1h',
    status: 'ongoing',
    icon: { name: 'Bot' } as any,
    pinned: false,
    updatedAt,
    messages: [],
  };
}

describe('RecentWorkSection', () => {
  beforeEach(() => {
    __setChatSessionsForTest([]);
  });

  afterEach(() => {
    __setChatSessionsForTest([]);
  });

  it('shows empty copy when there are no sessions', () => {
    const html = renderToStaticMarkup(createElement(RecentWorkSection));
    expect(html).toContain('data-testid="home-recent-work"');
    expect(html).toContain('data-testid="home-recent-work-empty"');
  });

  it('renders at most five recent sessions sorted by updatedAt', () => {
    __setChatSessionsForTest([
      makeSession('a', 'A', '2026-08-13T10:00:00.000Z'),
      makeSession('b', 'B', '2026-08-13T12:00:00.000Z'),
      makeSession('c', 'C', '2026-08-13T11:00:00.000Z'),
      makeSession('d', 'D', '2026-08-13T09:00:00.000Z'),
      makeSession('e', 'E', '2026-08-13T13:00:00.000Z'),
      makeSession('f', 'F', '2026-08-13T08:00:00.000Z'),
    ]);
    const html = renderToStaticMarkup(createElement(RecentWorkSection));
    expect(html).toContain('data-testid="home-recent-work-e"');
    expect(html).toContain('data-testid="home-recent-work-b"');
    expect(html).toContain('data-testid="home-recent-work-c"');
    expect(html).toContain('data-testid="home-recent-work-a"');
    expect(html).toContain('data-testid="home-recent-work-d"');
    expect(html).not.toContain('data-testid="home-recent-work-f"');
  });
});
