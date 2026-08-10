/**
 * D3 live Start → Capture on cheapest safe official crew:
 * `official.document-intelligence` (local extract, est/max = 1 Credit, provider USD 0).
 *
 * Covers:
 * 1) API Quote→Reserve→Capture with ledger evidence (mock_ai=false)
 * 2) Browser Markets Run page Start path (upload fixture → Start → succeeded)
 *
 * Requires daily :8787 (MOCK/SCRIPTED off) + :5173. PLAYWRIGHT_LIVE=1 + REUSE_DEV=1.
 */
import { expect, test } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  API_V1,
  WEB_BASE,
  getWallet,
  getWalletLedger,
  isLiveSmokeEnabled,
  loginViaTestSession,
  waitForTaskTerminal,
} from './helpers';

const CONSUMER_EMAIL = process.env.PLAYWRIGHT_LIVE_EMAIL?.trim() || 'bernardtai@gmail.com';
const CREW_ID = 'official.document-intelligence';
const FIXTURE = resolve(
  process.cwd(),
  'design/official-crews/document-intelligence/fixture-intake.docx',
);
const OUT_DIR = resolve(process.cwd(), 'test-results/bounded-assistant-live-capture');
const DOCX_MIME =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

async function uploadDocxAsset(
  request: import('@playwright/test').APIRequestContext,
  cookieHeader: string,
  bytes: Buffer,
): Promise<string> {
  const intent = await request.post(`${API_V1}/assets/upload-intents`, {
    headers: { Cookie: cookieHeader, 'Content-Type': 'application/json' },
    data: {
      purpose: 'generic',
      mime_type: DOCX_MIME,
      byte_size: bytes.length,
      filename: 'fixture-intake.docx',
    },
  });
  expect(intent.ok(), await intent.text()).toBeTruthy();
  const intentBody = (await intent.json()) as { data: { asset_id: string } };
  const assetId = intentBody.data.asset_id;

  const put = await request.put(`${API_V1}/assets/${assetId}/upload`, {
    headers: { Cookie: cookieHeader, 'Content-Type': DOCX_MIME },
    data: bytes,
  });
  expect(put.ok(), `upload put ${put.status()}`).toBeTruthy();

  const complete = await request.post(`${API_V1}/assets/${assetId}/complete`, {
    headers: { Cookie: cookieHeader, 'Content-Type': 'application/json' },
    data: {},
  });
  expect(complete.ok(), await complete.text()).toBeTruthy();
  return assetId;
}

test.describe('Bounded Assistant live Start→Capture (document-intelligence)', () => {
  test.skip(!isLiveSmokeEnabled(), 'Set PLAYWRIGHT_LIVE=1');

  test('API Quote→Start→Capture Δ credits + ledger', async ({ browser, request }) => {
    test.setTimeout(180_000);
    mkdirSync(OUT_DIR, { recursive: true });

    const health = await request.get(`${API_V1}/health`);
    expect(health.ok()).toBeTruthy();
    const healthBody = (await health.json()) as {
      data?: { mock_ai_providers?: boolean; scripted_planner?: boolean };
    };
    expect(healthBody.data?.mock_ai_providers).toBe(false);
    expect(healthBody.data?.scripted_planner).toBe(false);

    const context = await browser.newContext();
    const auth = await loginViaTestSession(context.request, context, {
      email: CONSUMER_EMAIL,
    });
    const before = await getWallet(request, auth.cookieHeader);
    const bytes = readFileSync(FIXTURE);
    const assetId = await uploadDocxAsset(request, auth.cookieHeader, bytes);

    const quoteRes = await request.post(`${API_V1}/quotes`, {
      headers: { Cookie: auth.cookieHeader, 'Content-Type': 'application/json' },
      data: {
        source_type: 'crew',
        source_id: CREW_ID,
        input: { asset_ids: [assetId] },
      },
    });
    expect(quoteRes.ok(), await quoteRes.text()).toBeTruthy();
    const quote = (
      (await quoteRes.json()) as {
        data: { id: string; estimated_credits: number; max_reserved_credits: number };
      }
    ).data;
    expect(quote.estimated_credits).toBe(1);
    expect(quote.max_reserved_credits).toBe(1);

    const mid = await getWallet(request, auth.cookieHeader);
    expect(mid.available_credits).toBe(before.available_credits);
    expect(mid.reserved_credits).toBe(before.reserved_credits);

    const taskRes = await request.post(`${API_V1}/tasks`, {
      headers: {
        Cookie: auth.cookieHeader,
        'Content-Type': 'application/json',
        'Idempotency-Key': `live-di-api-${Date.now()}`,
      },
      data: {
        quote_id: quote.id,
        input: { asset_ids: [assetId] },
      },
    });
    expect(taskRes.ok(), await taskRes.text()).toBeTruthy();
    const task = ((await taskRes.json()) as { data: { id: string } }).data;

    const settled = await waitForTaskTerminal(request, auth.cookieHeader, task.id, 90_000);
    expect(settled.status, `${settled.error_code}: ${settled.error_message}`).toBe('succeeded');
    expect((settled.artifact_ids ?? []).length).toBeGreaterThan(0);

    const after = await getWallet(request, auth.cookieHeader);
    const delta = after.available_credits - before.available_credits;
    expect(after.reserved_credits).toBe(0);
    expect(delta).toBeLessThan(0);
    expect(Math.abs(delta)).toBeLessThanOrEqual(quote.max_reserved_credits);

    const ledger = await getWalletLedger(request, auth.cookieHeader);
    const taskEntries = ledger.filter(
      (e) => e.task_id === task.id || e.reference_id === task.id,
    );
    const reserve = taskEntries.find((e) => e.entry_type === 'reserve');
    const capture = taskEntries.find((e) => e.entry_type === 'capture');
    expect(reserve, 'reserve ledger entry').toBeTruthy();
    expect(capture, 'capture ledger entry').toBeTruthy();
    expect(reserve!.amount_credits).toBeLessThan(0);
    expect(capture!.amount_credits).toBeLessThan(0);
    expect(Math.abs(capture!.amount_credits)).toBeLessThanOrEqual(
      Math.abs(reserve!.amount_credits),
    );
    expect(Math.abs(capture!.amount_credits)).toBeLessThanOrEqual(quote.max_reserved_credits);
    expect(taskEntries.some((e) => e.crew_id === CREW_ID)).toBeTruthy();

    const evidence = {
      path: 'api',
      crew_id: CREW_ID,
      mock_ai_providers: false,
      quote_id: quote.id,
      task_id: task.id,
      estimated_credits: quote.estimated_credits,
      max_reserved_credits: quote.max_reserved_credits,
      available_before: before.available_credits,
      available_after: after.available_credits,
      delta_available: delta,
      reserved_after: after.reserved_credits,
      reserve_amount: reserve!.amount_credits,
      capture_amount: capture!.amount_credits,
      artifact_ids: settled.artifact_ids,
      status: settled.status,
    };
    writeFileSync(resolve(OUT_DIR, 'api-capture-evidence.json'), JSON.stringify(evidence, null, 2));
    await context.close();
  });

  test('UI Markets Run → upload → Start → Capture', async ({ browser, request }) => {
    test.setTimeout(240_000);
    mkdirSync(OUT_DIR, { recursive: true });

    const health = await request.get(`${API_V1}/health`);
    expect(health.ok()).toBeTruthy();
    const healthBody = (await health.json()) as {
      data?: { mock_ai_providers?: boolean };
    };
    expect(healthBody.data?.mock_ai_providers).toBe(false);

    const context = await browser.newContext();
    const auth = await loginViaTestSession(context.request, context, {
      email: CONSUMER_EMAIL,
      locale: 'zh-TW',
    });
    const before = await getWallet(request, auth.cookieHeader);

    const page = await context.newPage();
    await page.addInitScript(() => {
      localStorage.setItem('btai_locale', 'zh-TW');
    });

    await page.goto(`${WEB_BASE}/crews/${CREW_ID}/run`);
    await expect(page.locator('input[type="file"]').first()).toBeVisible({ timeout: 60_000 });

    await page.locator('input[type="file"]').first().setInputFiles(FIXTURE);

    // Wait for Quote after upload (est 1 Credit).
    const startBtn = page.getByRole('button', { name: /開始製作|Start|开始制作/i });
    await expect(startBtn).toBeEnabled({ timeout: 60_000 });

    const taskCreate = page.waitForResponse(
      (res) =>
        res.request().method() === 'POST' &&
        res.url().includes('/v1/tasks') &&
        res.status() < 400,
      { timeout: 60_000 },
    );
    await startBtn.click();
    const taskRes = await taskCreate;
    const taskBody = (await taskRes.json()) as { data: { id: string } };
    const taskId = taskBody.data.id;
    expect(taskId).toBeTruthy();

    const settled = await waitForTaskTerminal(request, auth.cookieHeader, taskId, 90_000);
    expect(settled.status, `${settled.error_code}: ${settled.error_message}`).toBe('succeeded');

    const after = await getWallet(request, auth.cookieHeader);
    const delta = after.available_credits - before.available_credits;
    expect(after.reserved_credits).toBe(0);
    expect(delta).toBe(-1);

    const ledger = await getWalletLedger(request, auth.cookieHeader);
    const capture = ledger.find(
      (e) =>
        e.entry_type === 'capture' &&
        (e.task_id === taskId || e.reference_id === taskId),
    );
    expect(capture?.amount_credits).toBe(-1);
    expect(capture?.crew_id).toBe(CREW_ID);

    await page.screenshot({
      path: resolve(OUT_DIR, 'ui-run-capture.png'),
      fullPage: true,
    });
    writeFileSync(
      resolve(OUT_DIR, 'ui-capture-evidence.json'),
      JSON.stringify(
        {
          path: 'ui-markets-run',
          crew_id: CREW_ID,
          task_id: taskId,
          available_before: before.available_credits,
          available_after: after.available_credits,
          delta_available: delta,
          capture_amount: capture?.amount_credits,
          status: settled.status,
          mock_ai_providers: false,
        },
        null,
        2,
      ),
    );

    await context.close();
  });
});
