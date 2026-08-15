import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyStableSessionTabOrder,
  moveSessionTab,
  pickVisibleSessions,
  SessionTabs,
  sessionHasRunningCrew,
  stableSessionTabOrder,
} from './SessionTabs';
import { __setChatSessionsForTest, type ChatSession } from './chatSessions';

vi.mock('../../hooks/useLocale', () => ({
  useLocale: () => 'en',
  useLocaleActions: () => ({ cycleLocale: vi.fn() }),
}));

vi.mock('../../hooks/useIsDesktop', () => ({
  useIsDesktop: () => true,
}));

vi.mock('../../hooks/useBootstrap', () => ({
  useBootstrap: () => ({
    wallet: { available_credits: 1000 },
    loading: false,
  }),
}));

vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({
    session: {
      user: {
        id: 'user-1',
        email: 'test@example.com',
        display_name: 'Test User',
        avatar_url: null,
        locale: 'en',
      },
    },
    signOut: vi.fn(),
  }),
}));

vi.mock('../../hooks/useTheme', () => ({
  useTheme: () => ({ mode: 'dark', toggleMode: vi.fn() }),
}));

vi.mock('react-router-dom', () => ({
  useLocation: () => ({ pathname: '/app/chats/chat-1' }),
  useNavigate: () => vi.fn(),
  Link: ({ children, to, ...props }: { children?: React.ReactNode; to: string }) =>
    createElement('a', { href: to, ...props }, children),
}));

vi.mock('../avatars/MiniavsAvatar', () => ({
  MiniavsAvatar: () => createElement('div', { 'data-testid': 'mock-avatar' }),
}));

vi.mock('./chatSessions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./chatSessions')>();
  return {
    ...actual,
    hydrateChatSessionsFromApi: vi.fn().mockResolvedValue(true),
  };
});

function makeSession(
  id: string,
  title: string,
  status: ChatSession['status'] = 'ongoing',
  pinned = false,
): ChatSession {
  return {
    id,
    title,
    creator: 'you',
    credits: '—',
    timeLabel: 'New',
    status,
    icon: { name: 'Bot' } as any,
    pinned,
    updatedAt: new Date().toISOString(),
    messages: [],
  };
}

function renderTabs(props: { pathname?: string } = {}) {
  return renderToStaticMarkup(createElement(SessionTabs, props));
}

describe('SessionTabs', () => {
  beforeEach(() => {
    __setChatSessionsForTest([]);
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('btai.sessionTabOrder.v1');
    }
  });

  afterEach(() => {
    __setChatSessionsForTest([]);
  });

  it('renders Home tab always in fixed leading area', () => {
    __setChatSessionsForTest([]);
    const html = renderTabs();
    expect(html).toContain('data-testid="session-tabs-leading"');
    expect(html).toContain('data-testid="session-tab-home"');
    expect(html).toContain('Workspace');
    expect(html).toContain('data-testid="session-tabs-pin-filter"');
  });

  it('renders chat sessions as chips with close buttons in scroll lane', () => {
    __setChatSessionsForTest([
      makeSession('chat-1', 'Video project'),
    ]);
    const html = renderTabs();
    expect(html).toContain('data-testid="session-tabs-scroll"');
    expect(html).toContain('session-tab-chip');
    expect(html).toContain('data-testid="session-tab-close-chat-1"');
    expect(html).toContain('session-tab-active');
  });

  it('renders trailing Credits and Profile dropdown', () => {
    const html = renderTabs();
    expect(html).toContain('data-testid="session-tabs-trailing"');
    expect(html).toContain('data-testid="profile-dropdown"');
    expect(html).toContain('aria-label="Wallet"');
  });

  it('renders a tab for each chat session from store', () => {
    __setChatSessionsForTest([
      makeSession('chat-1', 'Video project'),
      makeSession('chat-2', 'Brand story'),
    ]);
    const html = renderTabs();
    expect(html).toContain('data-testid="session-tab-chat-1"');
    expect(html).toContain('Video project');
    expect(html).toContain('data-testid="session-tab-chat-2"');
    expect(html).toContain('Brand story');
  });

  it('renders status indicator for each tab', () => {
    __setChatSessionsForTest([
      makeSession('chat-1', 'Video project', 'ongoing'),
      makeSession('chat-2', 'Brand story', 'planning'),
    ]);
    const html = renderTabs();
    expect(html).toContain('data-status="ongoing"');
    expect(html).toContain('data-status="planning"');
  });

  it('renders close button on each session tab', () => {
    __setChatSessionsForTest([
      makeSession('chat-1', 'Video project'),
    ]);
    const html = renderTabs();
    expect(html).toContain('data-testid="session-tab-close-chat-1"');
  });

  it('does not render close button on Home tab', () => {
    __setChatSessionsForTest([]);
    const html = renderTabs();
    expect(html).toContain('data-testid="session-tab-home"');
    expect(html).not.toContain('data-testid="session-tab-close-home"');
  });

  it('renders empty state message when no sessions', () => {
    __setChatSessionsForTest([]);
    const html = renderTabs();
    expect(html).toContain('data-testid="session-tab-home"');
    expect(html).not.toContain('data-testid="session-tab-chat-');
  });

  it('keeps existing tab order when a later session is selected or updated', () => {
    const sessions = [
      makeSession('chat-a', 'A'),
      makeSession('chat-b', 'B'),
      makeSession('chat-c', 'C'),
    ];
    const ordered = applyStableSessionTabOrder(sessions, ['chat-a', 'chat-b', 'chat-c']);
    expect(ordered.map((s) => s.id)).toEqual(['chat-a', 'chat-b', 'chat-c']);
    expect(stableSessionTabOrder(['chat-a', 'chat-b', 'chat-c'], ['chat-c', 'chat-a', 'chat-b'])).toEqual([
      'chat-a',
      'chat-b',
      'chat-c',
    ]);
  });

  it('prepends newly seen sessions so a new chat sits next to Home', () => {
    expect(stableSessionTabOrder(['chat-a', 'chat-b'], ['chat-new', 'chat-a', 'chat-b'])).toEqual([
      'chat-new',
      'chat-a',
      'chat-b',
    ]);
  });

  it('reorders tabs locally when moving one onto another', () => {
    expect(moveSessionTab(['chat-a', 'chat-b', 'chat-c'], 'chat-c', 'chat-a')).toEqual([
      'chat-c',
      'chat-a',
      'chat-b',
    ]);
    expect(moveSessionTab(['chat-a', 'chat-b', 'chat-c'], 'chat-a', 'chat-c')).toEqual([
      'chat-b',
      'chat-c',
      'chat-a',
    ]);
  });

  it('marks chat chips as draggable', () => {
    __setChatSessionsForTest([makeSession('chat-1', 'Video project')]);
    const html = renderTabs();
    expect(html).toContain('data-testid="session-tab-chat-1"');
    expect(html).toContain('draggable="true"');
    expect(html).not.toMatch(/data-testid="session-tab-home"[^>]*draggable="true"/);
  });

  it('appends an overflow active tab instead of moving it to the front', () => {
    const sessions = Array.from({ length: 13 }, (_, index) =>
      makeSession(`chat-${index + 1}`, `Chat ${index + 1}`),
    );
    const visible = pickVisibleSessions(sessions, 'chat-13', false);
    expect(visible.map((s) => s.id).at(-1)).toBe('chat-13');
    expect(visible[0]?.id).toBe('chat-1');
  });

  it('shows a running marker when a crew is in progress', () => {
    const running = makeSession('chat-run', 'Running crew');
    running.messages = [
      {
        id: 'msg-1',
        sender: 'ai',
        text: 'plan',
        time: 'now',
        crewRun: { taskId: 't1', artifactId: null, status: 'running' },
      },
    ];
    expect(sessionHasRunningCrew(running)).toBe(true);
    __setChatSessionsForTest([running]);
    const html = renderTabs({ pathname: '/app/chats/chat-run' });
    expect(html).toContain('data-running="true"');
    expect(html).toContain('session-tab-chip-running');
    expect(html).toContain('data-testid="session-tab-running-chat-run"');
    expect(html).toContain('session-tab-running-halo');
  });

  it('pickVisibleSessions keeps only pinned when filter is on', () => {
    const sessions = [
      makeSession('chat-a', 'A', 'ongoing', true),
      makeSession('chat-b', 'B', 'ongoing', false),
      makeSession('chat-c', 'C', 'ongoing', true),
    ];
    const visible = pickVisibleSessions(sessions, 'chat-b', true);
    expect(visible.map((s) => s.id)).toEqual(['chat-a', 'chat-c']);
  });
});
