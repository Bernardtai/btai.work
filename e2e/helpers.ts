import { type APIRequestContext, type BrowserContext, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Buffer } from 'node:buffer';

export const WEB_BASE =
  process.env.PLAYWRIGHT_WEB_BASE ??
  (process.env.PLAYWRIGHT_LIVE === '1' || process.env.PLAYWRIGHT_LIVE === 'true'
    ? 'http://localhost:5173'
    : 'http://localhost:5174');
export const API_BASE = (
  process.env.PLAYWRIGHT_API_BASE ??
  (process.env.PLAYWRIGHT_LIVE === '1' || process.env.PLAYWRIGHT_LIVE === 'true'
    ? 'http://localhost:8787'
    : 'http://localhost:8788')
).replace(/\/$/, '');
export const API_V1 = `${API_BASE}/v1`;

/** Load TEST_SESSION_SECRET from env or local .dev.vars (never hardcode). */
export function loadTestSessionSecret(): string {
  const fromEnv = process.env.TEST_SESSION_SECRET?.trim();
  if (fromEnv) return fromEnv;
  try {
    const raw = readFileSync(resolve(process.cwd(), '.dev.vars'), 'utf8');
    for (const line of raw.split('\n')) {
      const m = line.match(/^\s*TEST_SESSION_SECRET\s*=\s*(.+)\s*$/);
      if (m) return m[1]!.trim().replace(/^["']|["']$/g, '');
    }
  } catch {
    // ignore
  }
  throw new Error(
    'TEST_SESSION_SECRET missing — set env or .dev.vars (dev/test only).',
  );
}

export function isLiveSmokeEnabled(): boolean {
  return process.env.PLAYWRIGHT_LIVE === '1' || process.env.PLAYWRIGHT_LIVE === 'true';
}

export async function loginViaTestSession(
  request: APIRequestContext,
  context: BrowserContext,
  opts?: { credits?: number; email?: string; locale?: string },
): Promise<{ cookieHeader: string; userId: string; email: string }> {
  const secret = loadTestSessionSecret();
  const res = await request.post(`${API_V1}/auth/test-session`, {
    headers: {
      'Content-Type': 'application/json',
      'X-Test-Session-Secret': secret,
    },
    data: {
      locale: opts?.locale ?? 'zh-TW',
      ...(opts?.credits != null ? { credits: opts.credits } : {}),
      ...(opts?.email ? { email: opts.email } : {}),
    },
  });
  expect(res.ok(), `test-session failed: ${res.status()} ${await res.text()}`).toBeTruthy();
  const body = (await res.json()) as {
    data: { user: { id: string; email: string }; expires_at: string };
  };

  const setCookie = res.headers()['set-cookie'] ?? '';
  const match = /btai_session=([^;]+)/.exec(setCookie);
  expect(match, 'Set-Cookie must include btai_session').toBeTruthy();
  const token = match![1]!;

  // API cookie for credentialed fetch; web cookie helps AuthGuard first paint on :5173.
  const cookieUrls = Array.from(new Set([API_BASE, WEB_BASE]));
  await context.addCookies(
    cookieUrls.map((url) => ({
      name: 'btai_session',
      value: token,
      url,
      httpOnly: true,
      sameSite: 'Lax' as const,
    })),
  );

  return {
    cookieHeader: `btai_session=${token}`,
    userId: body.data.user.id,
    email: body.data.user.email,
  };
}

export async function getWallet(
  request: APIRequestContext,
  cookieHeader: string,
): Promise<{
  balance_credits: number;
  available_credits: number;
  reserved_credits: number;
}> {
  const res = await request.get(`${API_V1}/wallet`, {
    headers: { Cookie: cookieHeader },
  });
  expect(res.ok()).toBeTruthy();
  const body = (await res.json()) as {
    data: {
      balance_credits?: number;
      available_credits?: number;
      reserved_credits: number;
    };
  };
  const available = body.data.available_credits ?? body.data.balance_credits ?? 0;
  return {
    balance_credits: body.data.balance_credits ?? available,
    available_credits: available,
    reserved_credits: body.data.reserved_credits ?? 0,
  };
}

export type LedgerEntry = {
  id: string;
  entry_type: string;
  amount_credits: number;
  reference_id: string | null;
  task_id: string | null;
  crew_id: string | null;
};

export async function getWalletLedger(
  request: APIRequestContext,
  cookieHeader: string,
): Promise<LedgerEntry[]> {
  const res = await request.get(`${API_V1}/wallet/ledger`, {
    headers: { Cookie: cookieHeader },
  });
  expect(res.ok(), `ledger: ${res.status()} ${await res.text()}`).toBeTruthy();
  const body = (await res.json()) as { data: { entries: LedgerEntry[] } };
  return body.data.entries ?? [];
}

export const PROVIDER_ID_LEAK =
  /\b(deepseek|gemini|runware|openrouter|seedream|seedance|riverflow|siliconflow)\b/i;

export function assertNoProviderLeak(text: string, label: string) {
  expect(text, `${label} must not leak model/provider IDs`).not.toMatch(PROVIDER_ID_LEAK);
}

export async function waitForTaskTerminal(
  request: APIRequestContext,
  cookieHeader: string,
  taskId: string,
  timeoutMs = 120_000,
): Promise<{ status: string; artifact_ids?: string[]; error_code?: string; error_message?: string }> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const res = await request.get(`${API_V1}/tasks/${taskId}`, {
      headers: { Cookie: cookieHeader },
    });
    if (res.ok()) {
      const body = (await res.json()) as {
        data: {
          status: string;
          artifact_ids?: string[];
          output_artifact_ids?: string[];
          error_code?: string;
          error_message?: string;
        };
      };
      if (['succeeded', 'failed', 'cancelled'].includes(body.data.status)) {
        return {
          status: body.data.status,
          artifact_ids: body.data.output_artifact_ids ?? body.data.artifact_ids,
          error_code: body.data.error_code,
          error_message: body.data.error_message,
        };
      }
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(`Task ${taskId} did not reach terminal state within ${timeoutMs}ms`);
}

export async function uploadJpegAsset(
  request: APIRequestContext,
  cookieHeader: string,
  bytes: Buffer,
  filename = 'upload.jpg',
): Promise<string> {
  const intent = await request.post(`${API_V1}/assets/upload-intents`, {
    headers: { Cookie: cookieHeader, 'Content-Type': 'application/json' },
    data: {
      purpose: 'generic',
      mime_type: 'image/jpeg',
      byte_size: bytes.length,
      filename,
    },
  });
  expect(intent.ok(), `upload-intent: ${intent.status()} ${await intent.text()}`).toBeTruthy();
  const intentBody = (await intent.json()) as {
    data: { asset_id: string; upload_url: string };
  };
  const assetId = intentBody.data.asset_id;

  const put = await request.put(`${API_V1}/assets/${assetId}/upload`, {
    headers: { Cookie: cookieHeader, 'Content-Type': 'image/jpeg' },
    data: bytes,
  });
  expect(put.ok(), `upload put: ${put.status()}`).toBeTruthy();

  const complete = await request.post(`${API_V1}/assets/${assetId}/complete`, {
    headers: { Cookie: cookieHeader, 'Content-Type': 'application/json' },
    data: {},
  });
  expect(complete.ok(), `upload complete: ${complete.status()}`).toBeTruthy();
  return assetId;
}

/** PNG magic bytes */
export function isPng(bytes: Buffer): boolean {
  return (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  );
}

export function isPdf(bytes: Buffer): boolean {
  return bytes.length >= 4 && bytes.subarray(0, 4).toString('utf8') === '%PDF';
}

export function isMp4Ftyp(bytes: Buffer): boolean {
  return bytes.length >= 8 && bytes.subarray(4, 8).toString('utf8') === 'ftyp';
}
