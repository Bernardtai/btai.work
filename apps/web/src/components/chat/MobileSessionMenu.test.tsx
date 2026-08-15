import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MobileSessionMenu } from './MobileSessionMenu';
import { __setChatSessionsForTest, type ChatSession } from './chatSessions';

vi.mock('../../hooks/useLocale', () => ({
  useLocale: () => 'en',
  useLocaleActions: () => ({ cycleLocale: vi.fn() }),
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

vi.mock('../../hooks/useIsDesktop', () => ({
  useIsDesktop: () => false,
}));

vi.mock('../../hooks/useBootstrap', () => ({
  useBootstrap: () => ({
    wallet: { available_credits: 42 },
    loading: false,
  }),
}));

vi.mock('../../hooks/useTheme', () => ({
  useTheme: () => ({ mode: 'dark', toggleMode: vi.fn() }),
}));

vi.mock('react-router-dom', () => ({
  useLocation: () => ({ pathname: '/app' }),
  useNavigate: () => vi.fn(),
  NavLink: ({
    children,
    to,
    className,
    ...props
  }: {
    children?: React.ReactNode;
    to: string;
    className?: string | ((args: { isActive: boolean }) => string);
  }) => {
    const resolved = typeof className === 'function' ? className({ isActive: to === '/app' }) : className;
    return createElement('a', { href: to, className: resolved, ...props }, children);
  },
  Link: ({ children, to, ...props }: { children?: React.ReactNode; to: string }) =>
    createElement('a', { href: to, ...props }, children),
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

  it('renders credit balance chip on the top right when closed', () => {
    const html = renderMenu({ open: false });
    expect(html).toContain('data-testid="mobile-credit-chip"');
    expect(html).toContain('aria-label="Wallet"');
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

  it('shows primary nav tabs when open without direct profile link', () => {
    const html = renderMenu({ open: true });
    expect(html).toContain('data-testid="mobile-menu-nav"');
    expect(html).toContain('Workspace');
    expect(html).toContain('/app/markets');
    expect(html).toContain('/app/mycrews');
    expect(html).toContain('data-testid="mobile-menu-account-toggle"');
    expect(html).not.toContain('href="/app/profile"');
    expect(html).not.toContain('data-testid="mobile-menu-account-submenu"');
  });

  it('shows credits when open', () => {
    const html = renderMenu({ open: true });
    expect(html).toContain('data-testid="mobile-menu-credits"');
    expect(html).toContain('aria-label="Wallet"');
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
