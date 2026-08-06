/**
 * Grill choice contract regression — chat_052a1765ad4f43aa style_media text-only 400.
 * Reuses daily :5173/:8787 (PLAYWRIGHT_REUSE_DEV=1). No Start / no Credits spend.
 */
import { test, expect } from '@playwright/test';
import {
  API_V1,
  WEB_BASE,
  getWallet,
  isLiveSmokeEnabled,
  loginViaTestSession,
} from './helpers';

const CONSUMER_EMAIL = process.env.PLAYWRIGHT_LIVE_EMAIL?.trim() || 'bernardtai@gmail.com';
const CHAT_ID = 'chat_052a1765ad4f43aa';
const CHAT_PATH = `/app/chats/${CHAT_ID}`;

test.describe('Grill style_media text-only contract (live reuse)', () => {
  test.skip(!isLiveSmokeEnabled(), 'Set PLAYWRIGHT_LIVE=1');

  test('recommended Text-first option posts choice_id and accepts (not 400)', async ({
    browser,
    request,
  }) => {
    test.setTimeout(240_000);

    const health = await request.get(`${API_V1}/health`);
    expect(health.ok()).toBeTruthy();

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
    await context.addCookies([
      {
        name: 'btai_session',
        value: auth.cookieHeader.replace(/^btai_session=/, ''),
        url: WEB_BASE.includes('5173') ? 'http://localhost:5173' : WEB_BASE,
        httpOnly: true,
        sameSite: 'Lax',
      },
    ]);

    const walletBefore = await getWallet(request, auth.cookieHeader);

    const chatRes = await request.get(`${API_V1}/chats/${CHAT_ID}`, {
      headers: { Cookie: auth.cookieHeader },
    });
    expect(chatRes.ok(), `chat fetch ${chatRes.status()}`).toBeTruthy();
    const chatBody = (await chatRes.json()) as {
      data: {
        messages: Array<{
          role: string;
          planner_result?: {
            brief_field?: string;
            options?: Array<{ id: string; label: string }>;
          } | null;
        }>;
      };
    };
    const lastAi = [...chatBody.data.messages].reverse().find((m) => m.role === 'assistant');
    const options = lastAi?.planner_result?.options ?? [];
    const textOnly = options.find((o) => o.id === 'text-only');
    test.skip(
      !textOnly || lastAi?.planner_result?.brief_field !== 'style_media',
      'Chat no longer on style_media text-only grill — seed restored separately',
    );

    const page = await context.newPage();
    const posts: Array<{ status: number; body: unknown; payload: unknown }> = [];
    page.on('response', async (res) => {
      if (
        res.request().method() === 'POST' &&
        res.url().includes(`/v1/chats/${CHAT_ID}/messages`)
      ) {
        let body: unknown = null;
        let payload: unknown = null;
        try {
          body = await res.json();
        } catch {
          body = await res.text();
        }
        try {
          payload = res.request().postDataJSON();
        } catch {
          payload = res.request().postData();
        }
        posts.push({ status: res.status(), body, payload });
      }
    });

    await page.goto(CHAT_PATH);
    const btn = page.getByRole('button', { name: /Text-first, no illustrations/i });
    await expect(btn).toBeVisible({ timeout: 20_000 });
    await expect(btn).toBeEnabled();
    await btn.click();

    await expect
      .poll(() => posts.length, { timeout: 90_000 })
      .toBeGreaterThanOrEqual(1);

    const primary = posts[0]!;
    expect(primary.status, JSON.stringify(primary.body)).toBeGreaterThanOrEqual(200);
    expect(primary.status, JSON.stringify(primary.body)).toBeLessThan(300);
    expect(primary.status).not.toBe(400);
    const payload = primary.payload as { choice_id?: string; content?: string };
    expect(payload.choice_id).toBe('text-only');
    expect(payload.content?.trim().length).toBeGreaterThan(0);

    // After accept, style_media grill options leave; next grill or confirm appears.
    await expect(btn).toHaveCount(0, { timeout: 90_000 });

    const walletAfter = await getWallet(request, auth.cookieHeader);
    expect(walletAfter.balance_credits).toBe(walletBefore.balance_credits);

    const serious = consoleErrors.filter(
      (e) => !/favicon|Download the React DevTools|net::ERR_/i.test(e),
    );
    expect(serious, serious.join('\n')).toEqual([]);

    await context.close();
  });
});
