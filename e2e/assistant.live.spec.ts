/**
 * Live identity + Playwright + real AI I2I E2E.
 * Requires: daily :8787 (MOCK/SCRIPTED off) + :5173, provider keys in .dev.vars.
 * Never fabricates PASS; max 2 paid Start attempts with root-cause fix between.
 */
import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  API_BASE,
  API_V1,
  assertNoProviderLeak,
  getWallet,
  isLiveSmokeEnabled,
  isPng,
  loadTestSessionSecret,
  loginViaTestSession,
  waitForTaskTerminal,
} from './helpers';

const CONSUMER_EMAIL = process.env.PLAYWRIGHT_LIVE_EMAIL?.trim() || 'bernardtai@gmail.com';
const JPG_PATH = resolve(process.cwd(), 'design/snow/IMG20260717095318.jpg');
const OUT_DIR = resolve(process.cwd(), 'test-results/live-i2i-2026-08-01');

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***';
  return `${local.slice(0, 3)}***@${domain}`;
}

function isJpeg(bytes: Buffer): boolean {
  return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

/** PNG IHDR width/height (big-endian). */
function pngDimensions(bytes: Buffer): { width: number; height: number } | null {
  if (!isPng(bytes) || bytes.length < 24) return null;
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
  };
}

function jpegDimensions(bytes: Buffer): { width: number; height: number } | null {
  if (!isJpeg(bytes)) return null;
  let i = 2;
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) break;
    const marker = bytes[i + 1]!;
    if (marker === 0xd9 || marker === 0xda) break;
    const len = bytes.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xc3) {
      return {
        height: bytes.readUInt16BE(i + 5),
        width: bytes.readUInt16BE(i + 7),
      };
    }
    i += 2 + len;
  }
  return null;
}

/** Reject legacy mock solid-blue 32×32 (and tiny placeholders). */
function isLikelySolidBlueMock(bytes: Buffer): boolean {
  if (bytes.length < 200) return true;
  const dims = pngDimensions(bytes);
  if (dims && dims.width <= 32 && dims.height <= 32) return true;
  return false;
}

function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

test.describe('Assistant live I2I (consumer identity)', () => {
  test.describe.configure({ timeout: 780_000 });

  test('upload JPG → live Grill → image_editor → PNG artifact', async ({ browser, request }) => {
    test.skip(!isLiveSmokeEnabled(), 'PLAYWRIGHT_LIVE not enabled');
    loadTestSessionSecret();
    mkdirSync(OUT_DIR, { recursive: true });

    const evidence: Record<string, unknown> = {
      started_at: new Date().toISOString(),
      email_masked: maskEmail(CONSUMER_EMAIL),
    };

    // 1) Health must be live (process env, not .dev.vars alone).
    const health = await request.get(`${API_V1}/health`);
    expect(health.ok(), 'API health').toBeTruthy();
    const healthBody = (await health.json()) as {
      data?: { mock_ai_providers?: boolean; scripted_planner?: boolean };
    };
    expect(healthBody.data?.mock_ai_providers, 'mock must be false').toBe(false);
    expect(healthBody.data?.scripted_planner, 'scripted must be false').toBe(false);
    evidence.health = healthBody.data;

    const jpgBytes = readFileSync(JPG_PATH);
    expect(isJpeg(jpgBytes)).toBeTruthy();
    const sourceHash = sha256(jpgBytes);

    const context = await browser.newContext();
    const consoleErrors: string[] = [];
    context.on('page', (page) => {
      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
      });
    });

    const auth = await loginViaTestSession(context.request, context, {
      email: CONSUMER_EMAIL,
    });
    expect(auth.email.toLowerCase()).toBe(CONSUMER_EMAIL.toLowerCase());
    evidence.user_id_prefix = auth.userId.slice(0, 8);

    const walletBefore = await getWallet(request, auth.cookieHeader);
    evidence.credits_before = walletBefore;

    const page = await context.newPage();
    const apiStatuses: Array<{ url: string; status: number }> = [];
    page.on('response', (res) => {
      const url = res.url();
      if (url.includes('/v1/')) {
        apiStatuses.push({ url: url.replace(API_BASE, ''), status: res.status() });
      }
    });

    await page.goto('/app');
    await expect(page.locator('textarea').first()).toBeVisible({ timeout: 30_000 });

    // No mock/scripted banner
    await expect(page.getByTestId('dev-test-mode-banner')).toHaveCount(0);

    // Identity visible (masked check: local-part prefix)
    const bodyText = await page.locator('body').innerText();
    expect(bodyText.toLowerCase()).toContain(CONSUMER_EMAIL.slice(0, 3).toLowerCase());
    assertNoProviderLeak(bodyText, 'app shell before chat');

    // 2) New chat via UI: attach JPG then send I2I prompt
    const fileInput = page.locator('input[type="file"]').first();
    await fileInput.setInputFiles(JPG_PATH);

    // Wait for upload toast / attachment chip
    await page.waitForTimeout(1500);

    const prompt =
      '請保留原圖主體與構圖，把這張照片改成高質感電影感冬日雪景，輸出一張 PNG 圖片。不要製作影片或 PDF。';
    await page.locator('textarea').first().fill(prompt);
    await page.locator('form').first().locator('button[type="submit"]').click();

    await page.waitForURL(/\/app\/chats\/chat_/, { timeout: 90_000 });
    const chatUrl = page.url();
    const chatId = /chat_[a-f0-9]+/.exec(chatUrl)?.[0] ?? '';
    evidence.chat_id = chatId;
    evidence.chat_url = chatUrl;
    expect(chatId).toBeTruthy();

    // 3–4) Grill loop — answer only when needed; record Q/A
    const grillLog: Array<{ question?: string; answer?: string }> = [];
    const maxGrill = 10;
    for (let i = 0; i < maxGrill; i += 1) {
      await expect(page.getByTestId('dev-test-mode-banner')).toHaveCount(0);

      const runBtn = page.getByTestId('crew-run-start');
      if (await runBtn.isVisible().catch(() => false)) break;

      const pageSnap = await page.locator('body').innerText();
      // Must not be scripted PDF template grill
      expect(pageSnap).not.toMatch(/What should we deliver\?/i);

      const choiceGroup = page.locator('[role="group"] button');
      const choiceCount = await choiceGroup.count();
      if (choiceCount > 0) {
        // Prefer image / confirm / PNG-ish labels when present
        let clicked = false;
        for (let c = 0; c < choiceCount; c += 1) {
          const label = ((await choiceGroup.nth(c).innerText()) || '').trim();
          if (/image|圖片|确认|確認|開始|png|雪|電影|准备|準備|好了/i.test(label)) {
            grillLog.push({ answer: label.slice(0, 80) });
            await choiceGroup.nth(c).click();
            clicked = true;
            break;
          }
        }
        if (!clicked) {
          const label = ((await choiceGroup.first().innerText()) || '').trim();
          grillLog.push({ answer: label.slice(0, 80) });
          await choiceGroup.first().click();
        }
        await page.waitForTimeout(2000);
        continue;
      }

      const composer = page.locator('textarea').last();
      if (await composer.isVisible().catch(() => false)) {
        const q = pageSnap.slice(-400);
        grillLog.push({ question: q.slice(0, 200) });
        await composer.fill('確認：輸出一張電影感冬日雪景 PNG，保留原圖主體。開始建立 Crew。');
        await page.getByRole('button', { name: /傳送|Send/i }).click();
        await page.waitForTimeout(2500);
      }
    }
    evidence.grill = grillLog;

    const midWallet = await getWallet(request, auth.cookieHeader);
    expect(midWallet.balance_credits).toBe(walletBefore.balance_credits);
    evidence.credits_after_grill = midWallet;

    const beforeStartText = await page.locator('body').innerText();
    assertNoProviderLeak(beforeStartText, 'UI before Start');
    // Role-forward: expect image-edit oriented crew, not model ids
    expect(beforeStartText).toMatch(/修圖|設計師|Image|Editor|Crew/i);

    const runBtn = page.getByTestId('crew-run-start');
    await expect(runBtn).toBeVisible({ timeout: 120_000 });

    // Inspect crew via API for image_editor capability
    const chatRes = await request.get(`${API_V1}/chats/${chatId}`, {
      headers: { Cookie: auth.cookieHeader },
    });
    expect(chatRes.ok()).toBeTruthy();
    const chatBody = (await chatRes.json()) as {
      data: {
        crew_ref?: string | null;
        brief_json?: string | null;
        asset_ids?: string[];
      };
    };
    evidence.crew_ref_prefix = chatBody.data.crew_ref?.slice(0, 12);
    evidence.session_asset_count = chatBody.data.asset_ids?.length ?? 0;

    // 6) Start — one paid attempt after timeout root-cause fix (prior run already burned 2).
    let taskId = '';
    let settled: Awaited<ReturnType<typeof waitForTaskTerminal>> | null = null;

    evidence.start_attempt_1_at = new Date().toISOString();
    await runBtn.click();

    await page.waitForTimeout(3000);
    const tasksRes = await request.get(`${API_V1}/tasks?limit=5`, {
      headers: { Cookie: auth.cookieHeader },
    });
    expect(tasksRes.ok()).toBeTruthy();
    const tasksBody = (await tasksRes.json()) as {
      data:
        | Array<{ id: string; status: string }>
        | { tasks: Array<{ id: string; status: string }> };
    };
    const taskList = Array.isArray(tasksBody.data)
      ? tasksBody.data
      : (tasksBody.data.tasks ?? []);
    taskId = taskList[0]?.id ?? '';
    expect(taskId, 'task created').toBeTruthy();
    evidence.task_id = taskId;

    settled = await waitForTaskTerminal(request, auth.cookieHeader, taskId, 700_000);
    evidence.task_status = settled.status;
    evidence.task_error = settled.error_code ?? settled.error_message;

    expect(settled.status, `task terminal: ${settled.error_code} ${settled.error_message}`).toBe(
      'succeeded',
    );

    await expect(page.getByTestId('crew-run-complete')).toBeVisible({ timeout: 60_000 });
    const afterText = await page.locator('body').innerText();
    assertNoProviderLeak(afterText, 'UI after run');

    const artifactId = settled!.artifact_ids?.[0];
    expect(artifactId).toBeTruthy();
    evidence.artifact_id = artifactId;

    const art = await request.get(`${API_V1}/artifacts/${artifactId}/download`, {
      headers: { Cookie: auth.cookieHeader },
    });
    expect(art.ok()).toBeTruthy();
    const contentType = art.headers()['content-type'] ?? '';
    const bytes = Buffer.from(await art.body());
    const outPath = resolve(OUT_DIR, `artifact-${artifactId}.bin`);
    writeFileSync(outPath, bytes);

    const png = isPng(bytes);
    const jpeg = isJpeg(bytes);
    expect(png || jpeg, 'artifact must be PNG or JPEG').toBeTruthy();
    expect(/image\/(png|jpeg)/i.test(contentType) || png || jpeg).toBeTruthy();
    expect(isLikelySolidBlueMock(bytes), 'not mock solid-blue').toBe(false);
    expect(sha256(bytes)).not.toBe(sourceHash);

    const dims = png ? pngDimensions(bytes) : jpegDimensions(bytes);
    expect(dims, 'readable dimensions').toBeTruthy();
    expect(dims!.width).toBeGreaterThanOrEqual(256);
    expect(dims!.height).toBeGreaterThanOrEqual(256);

    const finalExt = png ? 'png' : 'jpg';
    const finalPath = resolve(OUT_DIR, `final-${chatId}.${finalExt}`);
    writeFileSync(finalPath, bytes);
    await page.screenshot({ path: resolve(OUT_DIR, `chat-${chatId}.png`), fullPage: true });

    evidence.artifact = {
      bytes: bytes.length,
      mime_guess: png ? 'image/png' : 'image/jpeg',
      content_type: contentType,
      width: dims!.width,
      height: dims!.height,
      path: finalPath,
      sha256_prefix: sha256(bytes).slice(0, 16),
    };

    const walletAfter = await getWallet(request, auth.cookieHeader);
    evidence.credits_after = walletAfter;
    evidence.credits_delta = walletBefore.balance_credits - walletAfter.balance_credits;
    // This run must Capture (balance drops) and must not leave *new* reservation
    // stuck above the pre-existing local orphan reserved debt.
    expect(walletAfter.balance_credits).toBeLessThan(walletBefore.balance_credits);
    expect(walletAfter.reserved_credits).toBeLessThanOrEqual(walletBefore.reserved_credits);
    evidence.reserved_delta = walletAfter.reserved_credits - walletBefore.reserved_credits;

    const hardErrors = consoleErrors.filter(
      (e) => !/favicon|ResizeObserver|Download the React DevTools/i.test(e),
    );
    evidence.console_errors = hardErrors.slice(0, 10);
    expect(hardErrors, `console errors: ${hardErrors.join(' | ')}`).toHaveLength(0);

    const badApi = apiStatuses.filter((s) => s.status >= 400 && !s.url.includes('/health'));
    evidence.api_4xx = badApi.slice(0, 20);
    // Soft: some 404 on polling is ok; Start/Quote/Task should be 2xx
    const criticalBad = badApi.filter((s) =>
      /\/(quotes|tasks|chats|artifacts)\b/.test(s.url),
    );
    expect(criticalBad, JSON.stringify(criticalBad)).toHaveLength(0);

    evidence.verdict = 'PASS';
    evidence.finished_at = new Date().toISOString();
    writeFileSync(resolve(OUT_DIR, 'evidence.json'), JSON.stringify(evidence, null, 2));

    await context.close();
  });
});
