import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionTabs } from './SessionTabs';
import { __setChatSessionsForTest, type ChatSession } from './chatSessions';

vi.mock('../../hooks/useLocale', () => ({
  useLocale: () => 'en',
}));

vi.mock('react-router-dom', () => ({
  useLocation: () => ({ pathname: '/app/chats/chat-1' }),
  useNavigate: () => vi.fn(),
}));

vi.mock('./chatSessions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./chatSessions')>();
  return {
    ...actual,
    hydrateChatSessionsFromApi: vi.fn().mockResolvedValue(true),
  };
});

function makeSession(id: string, title: string, status: ChatSession['status'] = 'ongoing'): ChatSession {
  return {
    id,
    title,
    creator: 'you',
    credits: '—',
    timeLabel: 'New',
    status,
    icon: { name: 'Bot' } as any,
    pinned: false,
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
  });

  afterEach(() => {
    __setChatSessionsForTest([]);
  });

  it('renders Home tab always', () => {
    __setChatSessionsForTest([]);
    const html = renderTabs();
    expect(html).toContain('data-testid="session-tab-home"');
    expect(html).toContain('Home');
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
    // Home tab should still be present
    expect(html).toContain('data-testid="session-tab-home"');
    // No session tabs
    expect(html).not.toContain('data-testid="session-tab-chat-');
  });
});
