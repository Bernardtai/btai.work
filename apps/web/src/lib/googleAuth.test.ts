import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { getGoogleAuthUrl, startGoogleAuth } from './googleAuth';

describe('googleAuth', () => {
  beforeEach(() => {
    vi.stubGlobal('window', {
      location: {
        origin: 'http://localhost:5173',
        href: 'http://localhost:5173/',
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('builds Google OAuth start URL with post-login redirect', () => {
    const url = getGoogleAuthUrl('/app');
    expect(url).toContain('/auth/google/start?redirect_uri=');
    expect(url).toContain(encodeURIComponent('http://localhost:5173/app'));
  });

  it('starts Google OAuth by assigning window.location.href', () => {
    startGoogleAuth('/app');
    expect(window.location.href).toContain('/auth/google/start?redirect_uri=');
  });
});
