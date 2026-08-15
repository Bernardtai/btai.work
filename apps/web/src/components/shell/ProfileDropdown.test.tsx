import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ProfileDropdown } from './ProfileDropdown';

vi.mock('../../hooks/useLocale', () => ({
  useLocale: () => 'en',
  useLocaleActions: () => ({ cycleLocale: vi.fn() }),
}));

vi.mock('../../hooks/useTheme', () => ({
  useTheme: () => ({ mode: 'dark', toggleMode: vi.fn() }),
}));

vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({
    session: {
      user: {
        id: 'user-1',
        email: 'bernard@example.com',
        display_name: 'Bernard',
        avatar_url: null,
        locale: 'en',
      },
    },
    signOut: vi.fn(),
  }),
}));

vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
  Link: ({ children, to, ...props }: { children?: React.ReactNode; to: string }) =>
    createElement('a', { href: to, ...props }, children),
}));

vi.mock('../../lib/userDisplay', () => ({
  userDisplayName: () => 'Bernard',
  userAvatarSeed: () => 'user-1',
}));

vi.mock('../avatars/MiniavsAvatar', () => ({
  MiniavsAvatar: () => createElement('div', { 'data-testid': 'mock-avatar' }),
}));

describe('ProfileDropdown', () => {
  it('renders trigger when session exists', () => {
    const html = renderToStaticMarkup(createElement(ProfileDropdown));
    expect(html).toContain('data-testid="profile-dropdown"');
    expect(html).toContain('data-testid="profile-dropdown-trigger"');
    expect(html).not.toContain('data-testid="profile-dropdown-menu"');
  });
});
