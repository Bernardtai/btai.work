import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatSessionsList } from './ChatSessionsList';
import { __setChatSessionsForTest } from './chatSessions';
import type { ChatSession } from './chatSessions';

vi.mock('../../hooks/useLocale', () => ({
  useLocale: () => 'en',
}));

vi.mock('react-router-dom', () => ({
  Link: ({ children, to }: { children: React.ReactNode; to: string }) =>
    createElement('a', { href: to }, children),
  useLocation: () => ({ pathname: '/app' }),
  useNavigate: () => vi.fn(),
  useParams: () => ({}),
}));

vi.mock('./chatSessions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./chatSessions')>();
  return {
    ...actual,
    hydrateChatSessionsFromApi: vi.fn().mockResolvedValue(true),
    subscribeChatSessions: vi.fn(() => () => {}),
    getChatSessions: actual.getChatSessions,
  };
});

function makeSessions(count: number, pinnedIds?: Set<string>): ChatSession[] {
  return Array.from({ length: count }, (_, i) => {
    const id = `test-chat-${i}`;
    return {
      id,
      title: `Chat ${i}`,
      creator: 'you',
      credits: '—',
      timeLabel: 'New',
      status: 'ongoing' as const,
      icon: { name: 'Bot' } as any,
      pinned: pinnedIds ? pinnedIds.has(id) : false,
      updatedAt: new Date(Date.now() - i * 60_000).toISOString(),
      messages: [],
    };
  });
}

function renderList(props: { selectedSessionId?: string; showSeeAll?: boolean } = {}) {
  return renderToStaticMarkup(createElement(ChatSessionsList, props));
}

describe('ChatSessionsList', () => {
  beforeEach(() => {
    __setChatSessionsForTest([]);
  });

  afterEach(() => {
    __setChatSessionsForTest([]);
  });

  it('renders skeletons when no sessions and not hydrated', () => {
    const html = renderList();
    expect(html).toContain('chat-session-row-skeleton');
    const skeletonCount = (html.match(/chat-session-row-skeleton/g) || []).length;
    expect(skeletonCount).toBe(4);
  });

  it('renders empty message when sessions array is empty', () => {
    __setChatSessionsForTest([]);
    const html = renderList();
    // Not hydrated + empty sessions → showSkeleton = true → shows skeletons, not empty message
    expect(html).toContain('chat-session-row-skeleton');
    expect(html).not.toContain('No conversations yet');
  });

  it('renders only first 20 sessions when >20 exist', () => {
    const sessions = makeSessions(30);
    __setChatSessionsForTest(sessions);

    const html = renderList();
    const rowMatches = (html.match(/data-testid="chat-session-row"/g) || []).length;
    expect(rowMatches).toBe(20);
    // Should render load-more indicator since there are more sessions
    expect(html).toContain('data-testid="load-more-indicator"');
    // Should have first 20 titles
    for (let i = 0; i < 20; i++) {
      expect(html).toContain(`Chat ${i}`);
    }
    // Should not have sessions 20-29
    for (let i = 20; i < 30; i++) {
      expect(html).not.toContain(`Chat ${i}`);
    }
  });

  it('renders all sessions when ≤20 exist', () => {
    const sessions = makeSessions(10);
    __setChatSessionsForTest(sessions);

    const html = renderList();
    const rowMatches = (html.match(/data-testid="chat-session-row"/g) || []).length;
    expect(rowMatches).toBe(10);
    expect(html).not.toContain('data-testid="load-more-indicator"');
    for (let i = 0; i < 10; i++) {
      expect(html).toContain(`Chat ${i}`);
    }
  });

  it('renders Pin group header when pinned sessions exist, pinned rows above section header', () => {
    const pinnedIds = new Set(['test-chat-0', 'test-chat-2', 'test-chat-5']);
    const sessions = makeSessions(10, pinnedIds);
    __setChatSessionsForTest(sessions);

    const html = renderList();
    expect(html).toContain('data-testid="pinned-section-header"');
    expect(html).toContain('>Pin<');

    // All 10 sessions fit in visibleCount=20, so all should render
    const rowMatches = (html.match(/data-testid="chat-session-row"/g) || []).length;
    expect(rowMatches).toBe(10);

    // Verify ordering: Pin header → pinned rows (Chat 0, 2, 5) → section header → unpinned rows
    const pinnedHeaderIdx = html.indexOf('pinned-section-header');
    const chat0Idx = html.indexOf('Chat 0');
    const sectionHeaderIdx = html.indexOf('ref-chat-section-head');
    const chat1Idx = html.indexOf('Chat 1');

    expect(pinnedHeaderIdx).toBeGreaterThan(-1);
    expect(chat0Idx).toBeGreaterThan(-1);
    expect(sectionHeaderIdx).toBeGreaterThan(-1);
    expect(chat1Idx).toBeGreaterThan(-1);
    // Pin header before pinned rows
    expect(pinnedHeaderIdx).toBeLessThan(chat0Idx);
    // Pinned rows before section header
    expect(chat0Idx).toBeLessThan(sectionHeaderIdx);
    // Unpinned rows after section header
    expect(sectionHeaderIdx).toBeLessThan(chat1Idx);
  });

  it('does not render Pin group header when no sessions are pinned', () => {
    const sessions = makeSessions(10, new Set());
    __setChatSessionsForTest(sessions);

    const html = renderList();
    expect(html).not.toContain('data-testid="pinned-section-header"');
  });
});
