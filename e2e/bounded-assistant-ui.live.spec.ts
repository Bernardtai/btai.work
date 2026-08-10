/**
 * B9 live UI: Grill → build-crew CTA → Quote → Start CTA visible.
 * Locales: en / zh-TW / zh-CN. Does NOT click Start (Capture covered by
 * bounded-assistant-start-capture.live.spec.ts on cheapest official crew).
 *
 * Requires daily :8787 (MOCK/SCRIPTED off) + :5173. PLAYWRIGHT_LIVE=1 + REUSE_DEV=1.
 */
import { expect, test, type ConsoleMessage, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  API_V1,
  WEB_BASE,
  assertNoProviderLeak,
  getWallet,
  isLiveSmokeEnabled,
  loginViaTestSession,
} from './helpers';

const CONSUMER_EMAIL = process.env.PLAYWRIGHT_LIVE_EMAIL?.trim() || 'bernardtai@gmail.com';
const OUT_DIR = resolve(process.cwd(), 'test-results/bounded-assistant-live-ui');

const LOCALES = [
  {
    id: 'en' as const,
    storage: 'en',
    seed: 'I need a short one-page plain-text QA brief about a weekend community cafe event. Text only, no illustrations.',
    cta: /Build Crew|建立 Crew/,
    start: /Start|開始製作|开始制作/,
  },
  {
    id: 'zh-TW' as const,
    storage: 'zh-TW',
    seed: '請幫我寫一份純文字品管 brief，主題是週末社區咖啡活動，約一頁，不要插圖。',
    cta: /建立 Crew|Build Crew/,
    start: /開始製作|Start|开始制作/,
  },
  {
    id: 'zh-CN' as const,
    storage: 'zh-CN',
    seed: '请帮我写一份纯文字品管 brief，主题是周末社区咖啡活动，约一页，不要插图。',
    cta: /建立 Crew|Build Crew/,
    start: /开始制作|開始製作|Start/,
  },
];

function guardConsole(page: Page) {
  const errors: string[] = [];
  page.on('console', (message: ConsoleMessage) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(String(error)));
  return errors;
}

function filterBenign(errors: string[]) {
  return errors.filter(
    (e) => !/favicon|ResizeObserver|Download the React DevTools|net::ERR_/i.test(e),
  );
}

async function clickPreferredGrillChoice(page: Page): Promise<boolean> {
  const group = page.locator('[role="group"]').filter({ has: page.locator('button') }).last();
  if ((await group.count()) === 0) return false;
  const recommended = group.locator('button.ref-chat-choice-recommended').first();
  if (await recommended.isVisible().catch(() => false)) {
    await recommended.click();
    return true;
  }
  // Prefer confirm / text-only / plain-text style labels when present.
  const preferred = group
    .locator('button')
    .filter({
      hasText:
        /confirm|準備好|准备好|text-only|text-first|Plain text|純文字|纯文字|Markdown|\.txt|short|短|casual|輕鬆|轻松/i,
    })
    .first();
  if (await preferred.isVisible().catch(() => false)) {
    await preferred.click();
    return true;
  }
  const first = group.locator('button').first();
  if (await first.isVisible().catch(() => false)) {
    await first.click();
    return true;
  }
  return false;
}

test.describe('Bounded Assistant live UI (三語 Grill→CTA→Quote)', () => {
  test.skip(!isLiveSmokeEnabled(), 'Set PLAYWRIGHT_LIVE=1');

  for (const locale of LOCALES) {
    test(`${locale.id}: Grill → CTA → crew plan Quote + Start visible`, async ({
      browser,
      request,
    }) => {
      test.setTimeout(420_000);
      mkdirSync(OUT_DIR, { recursive: true });

      const health = await request.get(`${API_V1}/health`);
      expect(health.ok()).toBeTruthy();
      const healthBody = (await health.json()) as {
        data?: { mock_ai_providers?: boolean; scripted_planner?: boolean };
      };
      expect(healthBody.data?.mock_ai_providers, 'must be live (MOCK off)').toBe(false);
      expect(healthBody.data?.scripted_planner, 'must be live (SCRIPTED off)').toBe(false);

      const context = await browser.newContext();
      const auth = await loginViaTestSession(context.request, context, {
        email: CONSUMER_EMAIL,
        locale: locale.storage,
      });
      const walletBefore = await getWallet(request, auth.cookieHeader);

      const page = await context.newPage();
      const errors = guardConsole(page);
      await page.addInitScript((loc) => {
        localStorage.setItem('btai_locale', loc);
      }, locale.storage);

      // Desktop `/app/chats` redirects to Home — start from TaskPromptCard on `/app`.
      await page.goto(`${WEB_BASE}/app`);
      await expect(page.locator('textarea').first()).toBeVisible({ timeout: 60_000 });

      const composer = page.locator('textarea').first();
      await composer.fill(locale.seed);
      await page.locator('form').first().locator('button[type="submit"]').click();
      await page.waitForURL(/\/app\/chats\/chat_/, { timeout: 120_000 });

      // Walk Grill until build-crew CTA or crew_plan appears (live planner).
      let reachedCta = false;
      let reachedPlan = false;
      for (let i = 0; i < 12; i += 1) {
        const cta = page.getByTestId('build-crew-cta');
        const plan = page.getByTestId('crew-plan-card');
        if (await cta.isVisible().catch(() => false)) {
          reachedCta = true;
          break;
        }
        if (await plan.isVisible().catch(() => false)) {
          reachedPlan = true;
          break;
        }
        const clicked = await clickPreferredGrillChoice(page);
        if (!clicked) {
          await page.waitForTimeout(2_000);
          continue;
        }
        // Wait for next assistant turn.
        await page.waitForTimeout(1_500);
        await expect
          .poll(
            async () => {
              if (await page.getByTestId('build-crew-cta').isVisible().catch(() => false)) {
                return 'cta';
              }
              if (await page.getByTestId('crew-plan-card').isVisible().catch(() => false)) {
                return 'plan';
              }
              const groups = await page.locator('[role="group"] button').count();
              return groups > 0 ? 'grill' : 'pending';
            },
            { timeout: 180_000 },
          )
          .not.toBe('pending');
      }

      expect(
        reachedCta || reachedPlan,
        `${locale.id}: expected build-crew CTA or crew plan after Grill`,
      ).toBeTruthy();

      if (reachedCta && !reachedPlan) {
        const cta = page.getByTestId('build-crew-cta');
        await expect(cta).toBeVisible();
        await expect(cta).toContainText(locale.cta);
        const box = await cta.boundingBox();
        expect((box?.height ?? 0)).toBeGreaterThanOrEqual(44);

        const buildResponse = page.waitForResponse(
          (response) =>
            response.request().method() === 'POST' &&
            response.url().includes('/actions/build-crew') &&
            response.ok(),
          { timeout: 180_000 },
        );
        await cta.click();
        await expect(page.getByTestId('crew-build-skeleton')).toBeVisible({ timeout: 15_000 });
        await buildResponse;
      }

      await expect(page.getByTestId('crew-plan-card')).toBeVisible({ timeout: 180_000 });
      await expect(page.getByTestId('build-crew-cta')).toHaveCount(0);

      // Quote chips / Start CTA — Start not clicked (Capture = DI live spec).
      const startBtn = page.getByTestId('crew-run-start');
      await expect(startBtn).toBeVisible({ timeout: 120_000 });
      await expect(startBtn).toContainText(locale.start);
      await expect(startBtn).toBeEnabled();

      const quoteEst = page.getByTestId('crew-quote-estimated');
      if (await quoteEst.isVisible().catch(() => false)) {
        const quoteText = (await quoteEst.textContent()) ?? '';
        expect(quoteText.length).toBeGreaterThan(0);
      }

      const bodyText = (await page.textContent('body')) ?? '';
      assertNoProviderLeak(bodyText.replace(/mock providers/i, ''), `${locale.id} body`);

      // brief.confirmed must stay false until build-crew Receipt (API check).
      const pathMatch = page.url().match(/\/app\/chats\/([^/?#]+)/);
      const sessionId = pathMatch?.[1];
      expect(sessionId, 'session id in URL').toBeTruthy();
      const detail = await request.get(`${API_V1}/chats/${sessionId}`, {
        headers: { Cookie: auth.cookieHeader },
      });
      expect(detail.ok()).toBeTruthy();
      const detailBody = (await detail.json()) as {
        data: { run_context?: { brief?: { confirmed?: boolean } | null } | null };
      };
      const confirmed = detailBody.data.run_context?.brief?.confirmed;
      expect(confirmed === true, 'Grill must not elevate brief.confirmed').toBeFalsy();

      const walletAfter = await getWallet(request, auth.cookieHeader);
      expect(walletAfter.available_credits).toBe(walletBefore.available_credits);
      expect(walletAfter.reserved_credits).toBe(walletBefore.reserved_credits);

      await page.screenshot({
        path: resolve(OUT_DIR, `grill-cta-quote-${locale.id}.png`),
        fullPage: true,
      });
      writeFileSync(
        resolve(OUT_DIR, `grill-cta-quote-${locale.id}.json`),
        JSON.stringify(
          {
            locale: locale.id,
            session_id: sessionId,
            available_before: walletBefore.available_credits,
            available_after: walletAfter.available_credits,
            delta: walletAfter.available_credits - walletBefore.available_credits,
            brief_confirmed: confirmed ?? false,
            mock_ai: healthBody.data?.mock_ai_providers,
          },
          null,
          2,
        ),
      );

      expect(filterBenign(errors), filterBenign(errors).join('\n')).toEqual([]);
      await context.close();
    });
  }
});
