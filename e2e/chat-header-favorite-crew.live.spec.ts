/**
 * Live smoke: read header; favorite toggle + restore when crew linked.
 * Never deletes the historical session. Credits delta must be 0.
 * If the reference chat is not owned by the test session, uses an isolated fixture.
 */
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  API_V1,
  WEB_BASE,
  getWallet,
  isLiveSmokeEnabled,
  loginViaTestSession,
} from './helpers';

const OUT_DIR = resolve(process.cwd(), 'test-results');
const LIVE_CHAT_ID = process.env.LIVE_CHAT_ID ?? 'chat_2ace0a9ce3934690';

test.describe('Chat header live smoke', () => {
  test.skip(!isLiveSmokeEnabled(), 'Set PLAYWRIGHT_LIVE=1');

  test('read header + favorite restore; credits unchanged', async ({
    page,
    request,
    context,
  }) => {
    mkdirSync(OUT_DIR, { recursive: true });
    const auth = await loginViaTestSession(request, context);
    const walletBefore = await getWallet(request, auth.cookieHeader);

    let chatId = LIVE_CHAT_ID;
    let usedFixture = false;

    const existing = await request.get(`${API_V1}/chats/${LIVE_CHAT_ID}`, {
      headers: { Cookie: auth.cookieHeader },
    });

    if (!existing.ok()) {
      usedFixture = true;
      const crewRes = await request.post(`${API_V1}/my-crews`, {
        headers: {
          Cookie: auth.cookieHeader,
          'Content-Type': 'application/json',
        },
        data: {
          title: 'Live smoke Fav Crew',
          description: 'isolated fixture',
          icon: '📄',
          visibility: 'private',
        },
      });
      expect(crewRes.ok(), await crewRes.text()).toBeTruthy();
      const crewBody = (await crewRes.json()) as { data: { id: string } };

      const chatRes = await request.post(`${API_V1}/chats`, {
        headers: {
          Cookie: auth.cookieHeader,
          'Content-Type': 'application/json',
        },
        data: {
          title: 'Live smoke header chat',
          crew_ref: crewBody.data.id,
        },
      });
      expect(chatRes.ok(), await chatRes.text()).toBeTruthy();
      const chatBody = (await chatRes.json()) as { data: { id?: string; session?: { id: string } } };
      chatId = chatBody.data.id ?? chatBody.data.session?.id ?? '';
      expect(chatId).toBeTruthy();
    }

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${WEB_BASE}/app/chats/${chatId}`);

    const title = page.locator('#ai-chat-title');
    await expect(title).toBeVisible({ timeout: 60_000 });
    const titleText = (await title.textContent())?.trim() ?? '';
    expect(titleText.length).toBeGreaterThan(0);
    expect(titleText).not.toBe('Studio AI');

    const icon = page.getByTestId('chat-header-file-icon');
    await expect(icon).toBeVisible();
    const src = await icon.getAttribute('src');
    expect(src).toMatch(/\/file-icons\/[a-z0-9]+\.svg$/);

    await page.screenshot({
      path: resolve(
        OUT_DIR,
        usedFixture ? 'chat-header-live-fixture-after.png' : 'chat-header-live-url-after.png',
      ),
      fullPage: true,
    });

    await page.getByTestId('chat-header-menu-btn').click();
    const fav = page.getByTestId('chat-menu-favorite');
    if (await fav.isEnabled()) {
      const beforeLabel = ((await fav.textContent()) ?? '').trim();
      await fav.click();
      await page.getByTestId('chat-header-menu-btn').click();
      const midLabel = ((await page.getByTestId('chat-menu-favorite').textContent()) ?? '').trim();
      expect(midLabel).not.toBe(beforeLabel);
      await page.getByTestId('chat-menu-favorite').click();
      await page.getByTestId('chat-header-menu-btn').click();
      const afterLabel = ((await page.getByTestId('chat-menu-favorite').textContent()) ?? '').trim();
      expect(afterLabel).toBe(beforeLabel);
    }
    await page.keyboard.press('Escape');

    const walletAfter = await getWallet(request, auth.cookieHeader);
    expect(walletAfter.balance_credits).toBe(walletBefore.balance_credits);
    expect(walletAfter.reserved_credits).toBe(walletBefore.reserved_credits);

    // Historical chat must remain if we used it.
    if (!usedFixture) {
      const still = await request.get(`${API_V1}/chats/${LIVE_CHAT_ID}`, {
        headers: { Cookie: auth.cookieHeader },
      });
      expect(still.ok()).toBeTruthy();
    }
  });
});
