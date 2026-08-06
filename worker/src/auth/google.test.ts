import { describe, expect, it } from 'vitest';
import type { Env } from '../env';
import {
  DEV_GOOGLE_OAUTH_CALLBACK_URI,
  resolveGoogleOAuthCallbackUri,
  resolveOAuthRedirectUri,
} from './google';

function createEnv(overrides: Partial<Env> = {}): Env {
  return {
    ENVIRONMENT: 'development',
    PUBLIC_APP_URL: 'http://localhost:5173',
    PUBLIC_API_URL: 'http://localhost:8787',
    GOOGLE_CLIENT_ID: 'test-client',
    GOOGLE_CLIENT_SECRET: 'test-secret',
    GOOGLE_REDIRECT_URI: 'http://localhost:8787/v1/auth/google/callback',
    DB: {} as D1Database,
    KV: {} as KVNamespace,
    ASSETS: {} as R2Bucket,
    ...overrides,
  };
}

describe('resolveGoogleOAuthCallbackUri', () => {
  it('always uses the canonical worker callback in development', () => {
    expect(resolveGoogleOAuthCallbackUri(createEnv())).toBe(DEV_GOOGLE_OAUTH_CALLBACK_URI);
  });

  it('ignores production GOOGLE_REDIRECT_URI when ENVIRONMENT is development', () => {
    expect(
      resolveGoogleOAuthCallbackUri(
        createEnv({
          GOOGLE_REDIRECT_URI: 'https://api.btai.work/v1/auth/google/callback',
          PUBLIC_API_URL: 'https://api.btai.work',
        }),
      ),
    ).toBe(DEV_GOOGLE_OAUTH_CALLBACK_URI);
  });

  it('ignores a localhost frontend redirect URI in development', () => {
    expect(
      resolveGoogleOAuthCallbackUri(
        createEnv({
          GOOGLE_REDIRECT_URI: 'http://localhost:5173/v1/auth/google/callback',
          PUBLIC_API_URL: 'http://localhost:5173',
        }),
      ),
    ).toBe(DEV_GOOGLE_OAUTH_CALLBACK_URI);
  });

  it('uses GOOGLE_REDIRECT_URI in production', () => {
    expect(
      resolveGoogleOAuthCallbackUri(
        createEnv({
          ENVIRONMENT: 'production',
          GOOGLE_REDIRECT_URI: 'https://api.btai.work/v1/auth/google/callback',
        }),
      ),
    ).toBe('https://api.btai.work/v1/auth/google/callback');
  });

  it('strips a trailing slash from production GOOGLE_REDIRECT_URI', () => {
    expect(
      resolveGoogleOAuthCallbackUri(
        createEnv({
          ENVIRONMENT: 'production',
          GOOGLE_REDIRECT_URI: 'https://api.btai.work/v1/auth/google/callback/',
        }),
      ),
    ).toBe('https://api.btai.work/v1/auth/google/callback');
  });
});

describe('resolveOAuthRedirectUri', () => {
  it('keeps the post-login frontend origin from the start query param', () => {
    expect(
      resolveOAuthRedirectUri(createEnv(), 'http://localhost:5173'),
    ).toBe('http://localhost:5173');
  });

  it('defaults to the app home when no redirect_uri is provided', () => {
    expect(resolveOAuthRedirectUri(createEnv())).toBe('http://localhost:5173/app');
  });
});
