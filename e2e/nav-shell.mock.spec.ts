/**
 * App shell nav smoke: Tasks replaced by My Crews in desktop + mobile nav.
 * Canonical path: /app/mycrews. Tasks remain deep-linkable (not in shell nav).
 */
import { test, expect, type ConsoleMessage } from '@playwright/test';
import { API_BASE, loginViaTestSession } from './helpers';

const TASKS_NAV_RE = /^(Tasks|My tasks|任務|我的工作|任务)$/i;
const MY_CREWS_NAV_RE = /^(My Crews|My crews|我的團隊|我的团队)$/i;

async function seedSession(
  request: Parameters<typeof loginViaTestSession>[0],
  context: Parameters<typeof loginViaTestSession>[1],
) {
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
  return auth;
}

function attachConsoleGuard(page: import('@playwright/test').Page) {
  const errors: string[] = [];
  page.on('console', (msg: ConsoleMessage) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(String(err)));
  return errors;
}

test.describe('App shell nav — My Crews replaces Tasks', () => {
  test('desktop 1440: My Crews once, no Tasks; click → /app/mycrews; no FAB bob', async ({
    page,
    request,
    context,
  }) => {
    await seedSession(request, context);
    const errors = attachConsoleGuard(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.goto('/app');
    await expect(page.locator('.app-sidebar')).toBeVisible();

    const sidebar = page.locator('.app-sidebar nav[aria-label="Main"]');
    await expect(sidebar.getByRole('link')).toHaveCount(4);
    await expect(sidebar.getByRole('link', { name: TASKS_NAV_RE })).toHaveCount(0);
    await expect(sidebar.locator('a[href="/app/tasks"]')).toHaveCount(0);
    await expect(sidebar.locator('a[href^="/app/tasks/"]')).toHaveCount(0);
    await expect(sidebar.locator('a[href="/app/mycrews"]')).toHaveCount(1);
    await expect(sidebar.getByRole('link', { name: MY_CREWS_NAV_RE })).toHaveCount(1);
    await expect(page.locator('.ref-my-crew-float')).toHaveCount(0);

    await sidebar.locator('a[href="/app/mycrews"]').click();
    await expect(page).toHaveURL(/\/app\/mycrews(\/[^/]+)?\/?$/);
    await expect(page.locator('main')).toBeVisible();
    await expect(page.getByRole('button', { name: /Add Crew|新增 Crew/i })).toBeVisible();
    await expect(page.locator('.ref-floating-action.ref-my-crew-float')).toHaveCount(0);

    await page.goto('/app/tasks');
    await expect(page).toHaveURL(/\/app\/tasks(\/[^/]+)?\/?$/);
    await expect(page.locator('.app-sidebar a[href="/app/tasks"]')).toHaveCount(0);
    await expect(page.locator('main')).toBeVisible();

    await page.goto('/app/my-crews');
    await expect(page).toHaveURL(/\/app\/mycrews(\/[^/]+)?\/?$/);

    expect(errors, `console errors: ${errors.join('\n')}`).toEqual([]);
  });

  test('mobile 390: My Crews tab replaces Tasks; no My Crews FAB; create CTA present', async ({
    page,
    request,
    context,
  }) => {
    await seedSession(request, context);
    const errors = attachConsoleGuard(page);
    await page.setViewportSize({ width: 390, height: 844 });

    await page.goto('/app');
    const bottomNav = page.locator('nav[aria-label="Mobile navigation"]');
    await expect(bottomNav).toBeVisible();

    const items = bottomNav.locator('.ref-nav-item');
    await expect(items).toHaveCount(4);
    await expect(bottomNav.getByRole('link', { name: TASKS_NAV_RE })).toHaveCount(0);
    await expect(bottomNav.locator('a[href="/app/tasks"]')).toHaveCount(0);
    await expect(bottomNav.locator('a[href="/app/mycrews"]')).toHaveCount(1);

    await expect(page.locator('.ref-floating-action.ref-my-crew-float')).toHaveCount(0);
    await expect(page.locator('button.ref-floating-action[aria-label*="團隊"], button.ref-floating-action[aria-label*="Crews"]')).toHaveCount(0);

    const boxes = await items.evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return { width: r.width, height: r.height };
      }),
    );
    expect(boxes).toHaveLength(4);
    for (const box of boxes) {
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThan(40);
    }
    const widths = boxes.map((b) => b.width);
    expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(8);

    await bottomNav.locator('a[href="/app/mycrews"]').click();
    await expect(page).toHaveURL(/\/app\/mycrews/);
    await expect(page.getByRole('button', { name: /Add Crew|新增 Crew/i })).toBeVisible();
    await expect(page.locator('.ref-my-crew-float')).toHaveCount(0);
    await expect(page.locator('[class*="stagger"]')).toHaveCount(0);

    expect(errors, `console errors: ${errors.join('\n')}`).toEqual([]);
  });
});
