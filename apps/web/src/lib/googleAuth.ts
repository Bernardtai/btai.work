import { POST_LOGIN_PATH } from './routes';

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:8787/v1';

export function getGoogleAuthUrl(postLoginPath = POST_LOGIN_PATH): string {
  const postLoginUrl = `${window.location.origin}${postLoginPath}`;
  return `${API_BASE}/auth/google/start?redirect_uri=${encodeURIComponent(postLoginUrl)}`;
}

export function startGoogleAuth(postLoginPath = POST_LOGIN_PATH): void {
  window.location.href = getGoogleAuthUrl(postLoginPath);
}
