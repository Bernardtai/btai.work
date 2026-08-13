import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MobileSessionMenu } from './MobileSessionMenu';
import { __setChatSessionsForTest, type ChatSession } from './chatSessions';

vi.mock('../../hooks/useLocale', () => ({
  useLocale: () => 'en',
}));

vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({
    session: {
      user: {
        id: 'user-1',
        email: 'test@example.com',
        display_name: 'Test User',
      },
    },
  }),
}));

vi.mock('react-router-dom', () => ({
  useLocation: () => ({ pathname: '/app' }),
  useNavigate: () => vi.fn(),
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

vi.mock('../../lib/userDisplay', () => ({
  userDisplayName: () => 'Test User',
  userAvatarSeed: () => 'user-1',
}));

vi.mock('../avatars/MiniavsAvatar', () => ({
  MiniavsAvatar: () => createElement('div', { 'data-testid': 'mock-avatar' }),
}));

function makeSession(id: string, title: string): ChatSession {
  return {
    id,
    title,
    creator: 'you',
    credits: '—',
    timeLabel: 'New',
    status: 'ongoing',
    icon: { name: 'Bot' } as any,
    pinned: false,
    updatedAt: new Date().toISOString(),
    messages: [],
  };
}

function renderMenu(props: { open?: boolean } = {}) {
  return renderToStaticMarkup(
    createElement(MobileSessionMenu, {
      open: props.open ?? false,
      onOpenChange: () => {},
    }),
  );
}

describe('MobileSessionMenu', () => {
  beforeEach(() => {
    __setChatSessionsForTest([]);
  });

  afterEach(() => {
    __setChatSessionsForTest([]);
  });

  it('renders hamburger menu toggle button when closed', () => {
    const html = renderMenu({ open: false });
    expect(html).toContain('data-testid="mobile-menu-toggle"');
  });

  it('renders menu panel when open', () => {
    __setChatSessionsForTest([makeSession('chat-1', 'Video project')]);
    const html = renderMenu({ open: true });
    expect(html).toContain('data-testid="mobile-menu-panel"');
  });

  it('shows profile section with user name when open', () => {
    const html = renderMenu({ open: true });
    expect(html).toContain('data-testid="mobile-menu-profile"');
    expect(html).toContain('Test User');
  });

  it('shows chat sessions list when open', () => {
    __setChatSessionsForTest([
      makeSession('chat-1', 'Video project'),
      makeSession('chat-2', 'Brand story'),
    ]);
    const html = renderMenu({ open: true });
    expect(html).toContain('data-testid="mobile-menu-sessions"');
    expect(html).toContain('Video project');
    expect(html).toContain('Brand story');
  });

  it('does not render panel when closed', () => {
    const html = renderMenu({ open: false });
    expect(html).not.toContain('data-testid="mobile-menu-panel"');
  });
});
