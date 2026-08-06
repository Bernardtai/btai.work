/**
 * Mobile chat list drawer — output file icons + list layout (390×844).
 * Mocks GET /v1/chats so icons are deterministic without full planner runs.
 */
import { test, expect, type ConsoleMessage } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { API_BASE, loginViaTestSession } from './helpers';

const OUT_DIR = resolve(process.cwd(), 'test-results');

function attachConsoleGuard(page: import('@playwright/test').Page) {
  const errors: string[] = [];
  page.on('console', (msg: ConsoleMessage) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(String(err)));
  return errors;
}

test.describe('Mobile chat drawer file icons', () => {
  test('390×844: icons, scroll, select/close, no horizontal overflow', async ({
    page,
    request,
    context,
  }) => {
    mkdirSync(OUT_DIR, { recursive: true });
    const auth = await loginViaTestSession(request, context);
    await context.addCookies([
      {
        name: 'btai_session',
        value: auth.cookieHeader.replace(/^btai_session=/, ''),
        url: API_BASE,
        httpOnly: true,
        sameSite: 'Lax',
      },
    ]);

    const errors = attachConsoleGuard(page);
    await page.setViewportSize({ width: 390, height: 844 });

    await page.route('**/v1/chats', async (route) => {
      if (route.request().method() !== 'GET') {
        await route.continue();
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            sessions: [
              {
                id: 'chat_pdf_demo',
                title: '做一份純文字 PDF，主題很長會被兩行截斷用來驗證排版掃描性',
                status: 'active',
                pinned: false,
                crew_ref: null,
                last_message_at: new Date().toISOString(),
                message_count: 2,
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
                output_mime_type: 'application/pdf',
                expected_output_type: 'pdf',
              },
              {
                id: 'chat_image_demo',
                title: 'Generate a wallpaper image',
                status: 'active',
                pinned: false,
                crew_ref: null,
                last_message_at: new Date().toISOString(),
                message_count: 1,
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
                output_mime_type: 'image/png',
                expected_output_type: 'image',
              },
              {
                id: 'chat_video_demo',
                title: '雪景短片輸出',
                status: 'active',
                pinned: false,
                crew_ref: null,
                last_message_at: new Date().toISOString(),
                message_count: 1,
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
                output_mime_type: 'video/mp4',
                expected_output_type: 'video',
              },
              {
                id: 'chat_unknown_demo',
                title: '尚無結構化輸出類型的對話',
                status: 'active',
                pinned: false,
                crew_ref: null,
                last_message_at: new Date().toISOString(),
                message_count: 0,
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
                output_mime_type: null,
                expected_output_type: null,
              },
              ...Array.from({ length: 12 }, (_, i) => ({
                id: `chat_pad_${i}`,
                title: `額外列表項目 ${i + 1} 用來驗證抽屜內捲動不超出 viewport`,
                status: 'active' as const,
                pinned: false,
                crew_ref: null,
                last_message_at: new Date().toISOString(),
                message_count: 0,
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
                output_mime_type: null,
                expected_output_type: 'markdown',
              })),
            ],
          },
        }),
      });
    });

    await page.goto('/app');
    await expect(page.locator('button.ref-floating-action').first()).toBeVisible();
    await page.locator('button.ref-floating-action').first().click();

    const drawer = page.locator('.chat-list-drawer-panel');
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole('button', { name: /新建會話|New chat|新建会话/i })).toBeVisible();

    const icons = drawer.locator('[data-testid="chat-session-file-icon"]');
    await expect(icons.first()).toBeVisible();

    const srcs = await icons.evaluateAll((els) =>
      els.slice(0, 4).map((el) => el.getAttribute('src') || el.getAttribute('data-icon-src')),
    );
    expect(srcs[0]).toBe('/file-icons/pdf.svg');
    expect(srcs[1]).toBe('/file-icons/png.svg');
    expect(srcs[2]).toBe('/file-icons/mp4.svg');
    expect(srcs[3]).toBe('/file-icons/md.svg');

    const iconBoxes = await icons.evaluateAll((els) =>
      els.slice(0, 4).map((el) => {
        const r = el.getBoundingClientRect();
        return { w: r.width, h: r.height, visible: r.width > 0 && r.height > 0 };
      }),
    );
    for (const box of iconBoxes) {
      expect(box.w).toBeGreaterThanOrEqual(20);
      expect(box.h).toBeGreaterThanOrEqual(20);
      expect(box.visible).toBe(true);
    }

    const slotBoxes = await drawer.locator('.ref-chat-row-icon-slot').evaluateAll((els) =>
      els.slice(0, 4).map((el) => {
        const r = el.getBoundingClientRect();
        return { w: r.width, h: r.height };
      }),
    );
    for (const box of slotBoxes) {
      expect(box.w).toBeGreaterThanOrEqual(36);
      expect(box.h).toBeGreaterThanOrEqual(36);
    }

    await expect(drawer.getByRole('button', { name: /新建會話|New chat|新建会话/i })).toBeVisible();
    await expect(drawer.locator('.ref-chat-section-toggle')).toContainText(/對話|Chat|对话/);

    // Capture open state while assertions hold
    await page.screenshot({
      path: resolve(OUT_DIR, 'mobile-chat-drawer-file-icons-open-after.png'),
      fullPage: false,
    });

    const list = drawer.locator('[data-testid="chat-sessions-list"]');
    await expect(list).toBeVisible();

    const overflow = await drawer.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        clientWidth: el.clientWidth,
        scrollWidth: el.scrollWidth,
        overflowX: style.overflowX,
      };
    });
    expect(overflow.scrollWidth - overflow.clientWidth).toBeLessThanOrEqual(1);

    await list.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    const scrolled = await list.evaluate((el) => el.scrollTop > 0);
    expect(scrolled).toBe(true);

    await drawer.locator('[data-testid="chat-session-row"]').first().locator('button.ref-chat-row-main').click();
    await expect(page).toHaveURL(/\/app\/chats\/chat_pdf_demo/);

    // Re-open drawer and close via close control
    await page.goto('/app');
    await page.locator('button.ref-floating-action').first().click();
    await expect(page.locator('.chat-list-drawer-panel')).toBeVisible();
    await page.locator('.chat-list-drawer-panel button[aria-label]').first().click();
    await expect(page.locator('.chat-list-drawer-panel')).toHaveCount(0);

    await page.screenshot({
      path: resolve(OUT_DIR, 'mobile-chat-drawer-file-icons-after.png'),
      fullPage: false,
    });

    expect(errors, `console errors: ${errors.join('\n')}`).toEqual([]);
  });

  test('desktop 1440 smoke: sidebar intact; shared list icons when history panel present', async ({
    page,
    request,
    context,
  }) => {
    const auth = await loginViaTestSession(request, context);
    await context.addCookies([
      {
        name: 'btai_session',
        value: auth.cookieHeader.replace(/^btai_session=/, ''),
        url: API_BASE,
        httpOnly: true,
        sameSite: 'Lax',
      },
    ]);
    const errors = attachConsoleGuard(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.route('**/v1/chats', async (route) => {
      if (route.request().method() !== 'GET') {
        await route.continue();
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            sessions: [
              {
                id: 'chat_desk_pdf',
                title: 'Desktop PDF row',
                status: 'active',
                pinned: false,
                crew_ref: null,
                last_message_at: new Date().toISOString(),
                message_count: 1,
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
                output_mime_type: 'application/pdf',
                expected_output_type: 'pdf',
              },
            ],
          },
        }),
      });
    });

    await page.goto('/app');
    await expect(page.locator('.app-sidebar')).toBeVisible();
    await expect(page.locator('.app-sidebar nav[aria-label="Main"]')).toBeVisible();
    await expect(page.locator('.app-sidebar nav[aria-label="Main"] a')).toHaveCount(4);

    const panelIcon = page.locator(
      '.app-history-panel [data-testid="chat-session-file-icon"], .app-history-panel-inner [data-testid="chat-session-file-icon"]',
    );
    if ((await panelIcon.count()) > 0) {
      await expect(panelIcon.first()).toHaveAttribute('src', '/file-icons/pdf.svg');
    }

    const meaningful = errors.filter((e) => !/Failed to load resource:.*404/.test(e));
    expect(meaningful, `console errors: ${meaningful.join('\n')}`).toEqual([]);
  });
});
