import { createElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { LandingPage } from './LandingPage';
import type { Locale } from '../i18n';
import { t } from '../i18n';

const mockNavigate = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    Navigate: ({ to }: { to: string }) => createElement('div', { 'data-testid': 'navigate', 'data-to': to }),
    useNavigate: () => mockNavigate,
  };
});

vi.mock('../hooks/useAuth', () => ({
  useAuth: vi.fn(),
}));

vi.mock('../hooks/useLocale', () => ({
  useLocale: () => 'en',
}));

import { useAuth } from '../hooks/useAuth';

function renderLanding() {
  return renderToStaticMarkup(
    createElement(MemoryRouter, null, createElement(LandingPage)),
  );
}

describe('LandingPage', () => {
  it('redirects authenticated users to /app', () => {
    vi.mocked(useAuth).mockReturnValue({
      session: {
        user: {
          id: 'user-1',
          email: 'creator@btai.work',
          display_name: 'Creator',
          avatar_url: null,
          locale: 'en',
        },
        expires_at: new Date(Date.now() + 60_000).toISOString(),
      },
      loading: false,
      refresh: vi.fn(),
      signOut: vi.fn(),
    });

    const html = renderLanding();
    expect(html).toContain('data-testid="navigate"');
    expect(html).toContain('data-to="/app"');
  });

  it('renders hero and coming soon sections for guests', () => {
    vi.mocked(useAuth).mockReturnValue({
      session: null,
      loading: false,
      refresh: vi.fn(),
      signOut: vi.fn(),
    });

    const html = renderLanding();
    expect(html).toContain(t('en', 'landing.hero.cta'));
    expect(html).toContain('ref-landing-hero-cta');
    expect(html).toContain('<button');
    expect(html).toContain(t('en', 'landing.desktop.comingSoon'));
    expect(html).toContain(t('en', 'landing.api.comingSoon'));
    expect(html).toContain(t('en', 'landing.steps.title'));
    expect(html).toContain(t('en', 'landing.skills.title'));
    expect(html).toContain('href="/login"');
  });

  it('shows loading state while auth resolves', () => {
    vi.mocked(useAuth).mockReturnValue({
      session: null,
      loading: true,
      refresh: vi.fn(),
      signOut: vi.fn(),
    });

    const html = renderLanding();
    expect(html).toContain('aria-label="Loading"');
  });
});

describe('landing i18n', () => {
  const locales: Locale[] = ['en', 'zh-TW', 'zh-CN'];
  const requiredKeys = [
    'landing.hero.headline1',
    'landing.hero.cta',
    'landing.steps.title',
    'landing.skills.title',
    'landing.desktop.title',
    'landing.api.title',
    'landing.final.title',
    'landing.footer.login',
    'login.title',
    'login.google',
    'login.trial',
  ];

  it.each(locales)('includes required landing/login keys for %s', (locale) => {
    for (const key of requiredKeys) {
      const value = t(locale, key);
      expect(value).not.toBe(key);
      expect(value.length).toBeGreaterThan(0);
    }
  });
});
