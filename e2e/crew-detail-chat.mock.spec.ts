import { expect, test, type ConsoleMessage, type Page } from '@playwright/test';
import { API_BASE, loginViaTestSession } from './helpers';

const CREW_ID = 'official.snow-scene-short';
const DETAIL_PATH = `/crews/${CREW_ID}`;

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
}

function guardConsole(page: Page) {
  const errors: string[] = [];
  page.on('console', (message: ConsoleMessage) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(String(error)));
  return errors;
}

async function clickCenter(page: Page, locator: import('@playwright/test').Locator) {
  const box = await locator.boundingBox();
  expect(box, 'click target must have a rendered box').not.toBeNull();
  await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
}

async function tapCenter(page: Page, locator: import('@playwright/test').Locator) {
  const box = await locator.boundingBox();
  expect(box, 'tap target must have a rendered box').not.toBeNull();
  await page.touchscreen.tap(box!.x + box!.width / 2, box!.y + box!.height / 2);
}

test.describe('Crew detail → Crew-bound Chat', () => {
  test.use({ hasTouch: true });

  test.beforeEach(async ({ request, context }) => {
    await seedSession(request, context);
  });

  test('Markets card body opens detail while carousel controls stay independent', async ({
    page,
  }) => {
    const errors = guardConsole(page);
    const assetFailures: string[] = [];
    page.on('response', (response) => {
      if (
        response.status() === 404 &&
        ['image', 'media'].includes(response.request().resourceType())
      ) {
        assetFailures.push(response.url());
      }
    });

    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('/app/markets');

    const proposalCard = page.locator('.app-markets .ref-panel').filter({
      has: page.getByRole('heading', { name: /Editable|提案/i }),
    });
    const proposalLink = proposalCard.getByRole('link', { name: /Editable|提案/i });
    await expect(proposalLink).toBeVisible();
    await proposalLink.focus();
    await expect(proposalLink).toBeFocused();

    // Regression: a mouse/touch click on card copy (not its title) must open detail.
    await clickCenter(
      page,
      proposalCard.locator('p').filter({ hasText: /proposal|提案/i }).first(),
    );
    await expect(page).toHaveURL(/\/crews\/official\.structured-pdf-studio$/);
    await page.getByRole('button', { name: /Back|返回/i }).click();
    await expect(page).toHaveURL(/\/app\/markets$/);

    const socialCard = page.locator('.app-markets .ref-panel').filter({
      has: page.getByRole('heading', { name: /Social Post|社群/i }),
    });
    const socialCarousel = socialCard.getByRole('region');
    await socialCarousel.scrollIntoViewIfNeeded();
    const carouselBox = await socialCarousel.boundingBox();
    expect(carouselBox, 'carousel must have a rendered box').not.toBeNull();
    const cdp = await page.context().newCDPSession(page);
    const touchY = carouselBox!.y + carouselBox!.height / 2;
    const touchStartX = carouselBox!.x + carouselBox!.width * 0.75;
    const touchEndX = carouselBox!.x + carouselBox!.width * 0.25;
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: touchStartX, y: touchY }],
    });
    for (let step = 1; step <= 8; step += 1) {
      const progress = step / 8;
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: touchStartX + (touchEndX - touchStartX) * progress, y: touchY }],
      });
      await page.waitForTimeout(20);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(page).toHaveURL(/\/app\/markets$/);

    const secondSlide = socialCard.getByRole('button', {
      name: /Sample 2|範例 2|范例 2/i,
    });
    await expect(secondSlide).toHaveAttribute('aria-current', 'true');
    const firstSlide = socialCard.getByRole('button', {
      name: /Sample 1|範例 1|范例 1/i,
    });
    await firstSlide.click();
    await expect(page).toHaveURL(/\/app\/markets$/);
    await expect(firstSlide).toHaveAttribute('aria-current', 'true');

    // Multi-sample card chips remain part of the card's primary navigation area.
    await tapCenter(page, socialCard.locator('.ref-chip').first());
    await expect(page).toHaveURL(/\/crews\/official\.social-post-pack$/);
    await page.getByRole('button', { name: /Back|返回/i }).click();
    await expect(page).toHaveURL(/\/app\/markets$/);

    // The semantic card link remains keyboard operable with a clear accessible name.
    const socialLink = page
      .locator('.app-markets .ref-panel')
      .filter({ has: page.getByRole('heading', { name: /Social Post|社群/i }) })
      .getByRole('link', { name: /Social Post|社群/i });
    await socialLink.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/crews\/official\.social-post-pack$/);

    expect(assetFailures).toEqual([]);
    expect(errors.filter((error) => !/favicon|ResizeObserver/i.test(error))).toEqual([]);
  });

  test('Markets title → detail → back → detail → Build creates a Crew-bound Chat', async ({
    page,
  }) => {
    const errors = guardConsole(page);
    const assetFailures: string[] = [];
    page.on('response', (response) => {
      if (
        response.status() === 404 &&
        ['image', 'media'].includes(response.request().resourceType())
      ) {
        assetFailures.push(response.url());
      }
    });

    await page.goto('/app/markets');
    await expect(
      page.locator('.app-markets').getByRole('button', {
        name: /Run|Start run|Start making|開始製作|开始制作/i,
      }),
    ).toHaveCount(0);

    const snowTitle = page
      .locator('.app-markets h3 a')
      .filter({ hasText: /Snow Scene|雪景短片/i })
      .first();
    await snowTitle.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`${DETAIL_PATH}$`));

    const back = page.getByRole('button', { name: /Back|返回/i });
    await back.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/app\/markets$/);

    await snowTitle.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`${DETAIL_PATH}$`));

    const createResponse = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        /\/v1\/chats$/.test(response.url()) &&
        response.ok(),
    );
    const build = page.getByRole('button', {
      name: /Start run|Start making|開始製作|开始制作/i,
    });
    await build.focus();
    await page.keyboard.press('Enter');
    const response = await createResponse;
    const body = (await response.json()) as { data?: { id?: string } };

    await expect(page).toHaveURL(new RegExp(`/app/chats/${body.data?.id}$`));
    await expect(page.locator('.ref-chat-context')).toContainText(/Snow Scene|雪景短片/i);
    await expect(page.locator('.ref-chat-context')).toContainText(CREW_ID);
    await expect(page.locator('.ref-chat-message-ai')).toContainText(
      /provide the (Reference )?Photo|請提供參考?照片|请提供参考?照片/i,
    );

    expect(assetFailures).toEqual([]);
    expect(errors.filter((error) => !/favicon|ResizeObserver/i.test(error))).toEqual([]);
  });

  test('each Build creates a new Crew-bound Chat with an Assistant input question', async ({
    page,
  }) => {
    const errors = guardConsole(page);
    const createdIds: string[] = [];
    page.on('response', async (response) => {
      if (response.request().method() !== 'POST' || !/\/v1\/chats$/.test(response.url())) return;
      const body = (await response.json()) as { data?: { id?: string } };
      if (body.data?.id) createdIds.push(body.data.id);
    });

    await page.goto(DETAIL_PATH);
    const build = page.getByRole('button', {
      name: /Start run|Start making|開始製作|开始制作/i,
    });
    await build.click();

    await expect(page).toHaveURL(/\/app\/chats\/chat_/);
    await expect(page.locator('.ref-chat-context')).toContainText(/Snow Scene|雪景短片/i);
    await expect(page.locator('.ref-chat-context')).toContainText(CREW_ID);
    await expect(page.locator('.ref-chat-message-ai')).toContainText(
      /provide the (Reference )?Photo|請提供參考?照片|请提供参考?照片/i,
    );
    expect(page.url()).not.toContain('/run');

    const firstChatUrl = page.url();
    await page.goto(DETAIL_PATH);
    await build.click();
    await expect(page).toHaveURL(/\/app\/chats\/chat_/);
    expect(page.url()).not.toBe(firstChatUrl);
    expect(createdIds).toHaveLength(2);
    expect(new Set(createdIds).size).toBe(2);

    expect(errors.filter((error) => !/favicon|ResizeObserver/i.test(error))).toEqual([]);
  });

  test('prevents duplicate creation and stays on detail when Chat creation fails', async ({
    page,
  }) => {
    await page.goto(DETAIL_PATH);
    let createRequests = 0;
    await page.route('**/v1/chats', async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      createRequests += 1;
      await new Promise((resolve) => setTimeout(resolve, 150));
      await route.abort('failed');
    });

    const build = page.getByRole('button', {
      name: /Start run|Start making|開始製作|开始制作/i,
    });
    await build.dblclick();

    await expect(page).toHaveURL(new RegExp(`${DETAIL_PATH}$`));
    await expect(page.getByText(/Could not start task|無法開始任務|无法开始任务/i)).toBeVisible();
    await expect(build).toBeEnabled();
    expect(createRequests).toBe(1);
  });

  test('mobile Chat context fits the viewport and exposes accessible controls', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(DETAIL_PATH);
    const back = page.getByRole('button', { name: /Back|返回/i });
    await expect(back).toBeVisible();
    await expect(back).toHaveCSS('min-width', '44px');
    await page
      .locator('.crew-detail-run-cta')
      .getByRole('button', { name: /Start run|Start making|開始製作|开始制作/i })
      .click();
    await expect(page.locator('.ref-chat-context')).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
  });
});
