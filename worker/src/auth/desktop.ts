import { createHash, randomBytes } from 'node:crypto';

export function generateCodeVerifier(): string {
  return randomBytes(32).toString('base64url');
}

export function generateCodeChallenge(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url');
}

export interface DesktopAuthStatePayload {
  code_verifier: string;
  device_label: string;
  locale: string;
  created_at: string;
}

export function desktopOAuthStateKey(state: string): string {
  return `oauth:desktop:${state}`;
}
