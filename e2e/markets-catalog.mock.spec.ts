/**
 * Markets catalog mock flow: Launch Standard executable official crews (ADR-0011),
 * no SearchBar / See all, live samples only (no snow / scaffold grandfather), mobile 360 + desktop.
 *
 * Auth: real test-session cookie on API origin (same as nav-shell) — no localStorage stub.
 */
import { test, expect, type ConsoleMessage } from '@playwright/test';
import { API_BASE, loginViaTestSession } from './helpers';

const MARKETS_EXECUTABLE_COUNT = 12;

/** Unpublished stubs must not appear on Markets (coming-soon only). Snow is live. */
const UNPUBLISHED_STUB_RE = /coming soon|即將推出|即将推出/i;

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

test.describe('Markets official catalog', () => {
  test('mobile 360: twelve executable cards; Snow live; Knowledge Brief live', async ({
    page,
    request,
    context,
  }) => {
    await seedSession(request, context);
    const errors = attachConsoleGuard(page);
    await page.setViewportSize({ width: 360, height: 740 });

    await page.goto('/app/markets');
    await expect(page).toHaveURL(/\/app\/markets/);
    await expect(page.locator('.app-markets')).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByRole('heading', { name: /Crew Marketplace/i }),
    ).toBeVisible();

    await expect(page.locator('input[type="search"]')).toHaveCount(0);
    await expect(page.getByRole('link', { name: /See all|查看全部/i })).toHaveCount(0);

    await expect(page.locator('.app-markets h3')).toHaveCount(MARKETS_EXECUTABLE_COUNT, {
      timeout: 15_000,
    });
    // Markets cards + hero no longer expose Start making / View sample CTAs.
    await expect(
      page.locator('.app-markets').getByRole('button', { name: /Start making|開始製作|开始制作/i }),
    ).toHaveCount(0);
    await expect(
      page.locator('.app-markets').getByRole('button', { name: /View sample|查看範例|查看范例/i }),
    ).toHaveCount(0);
    await expect(
      page.locator('.app-markets').getByText(/Trial Credits ok|可用試用 Credits|可用试用 Credits/i),
    ).toHaveCount(0);

    const bodyText = await page.locator('.app-markets').innerText();
    expect(bodyText).toMatch(/Editable|提案|DOCX|PDF/i);
    expect(bodyText).toMatch(/Idea|靈感|灵感/i);
    expect(bodyText).toMatch(/Social|社群|贴文|貼文/i);
    expect(bodyText).toMatch(/QA|Brief|品管|潤稿|润稿/i);
    expect(bodyText).toMatch(/Brand|Visual|品牌|視覺|视觉/i);
    expect(bodyText).toMatch(/Wallpaper|壁紙|壁纸|Outpaint|外擴|外扩/i);
    expect(bodyText).toMatch(/Illustrated|插圖|插图|PDF/i);
    expect(bodyText).not.toMatch(UNPUBLISHED_STUB_RE);
    expect(bodyText).toMatch(/Honest Knowledge|誠實知識|知识简报/i);
    expect(bodyText).toMatch(/Document Intelligence|文件 Intelligence/i);
    expect(bodyText).toMatch(/Video Voice Enhancer|影片聲音增強器|视频声音增强器/i);
    expect(bodyText).toMatch(/Snow Scene|雪景短片/i);
    // No scaffold grandfather: live Markets cards must not show scaffold labels.
    await expect(page.locator('.app-markets').getByText(/Preview scaffold|預覽支架|预览支架/i)).toHaveCount(
      0,
    );

    const proposalImg = page.locator('.app-markets img[src*="proposal-preview"]');
    await expect(proposalImg.first()).toBeVisible({ timeout: 15_000 });
    await expect
      .poll(async () => {
        return proposalImg.first().evaluate((el) => {
          const img = el as HTMLImageElement;
          return img.naturalWidth >= 640 && img.naturalHeight >= 360 && img.complete;
        });
      })
      .toBe(true);

    const socialImg = page.locator('.app-markets img[src*="social-post"]');
    await expect(socialImg.first()).toBeVisible();
    await expect
      .poll(async () => {
        return socialImg.first().evaluate((el) => {
          const img = el as HTMLImageElement;
          return img.naturalWidth > 0 && img.complete;
        });
      })
      .toBe(true);

    const brandImg = page.locator(
      '.app-markets img[src*="brand-visual-key"], .app-markets img[src*="brand-visual-poster"], .app-markets img[src*="brand-visual-preview"]',
    );
    await expect(brandImg.first()).toBeVisible();
    await expect
      .poll(async () => {
        return brandImg.first().evaluate((el) => {
          const img = el as HTMLImageElement;
          return img.naturalWidth > 0 && img.complete;
        });
      })
      .toBe(true);

    await expect(page.locator('.app-markets').getByText(/→/).first()).toBeVisible();
    await expect(page.locator('.app-markets .ref-chip').first()).toBeVisible();

    await page.screenshot({
      path: 'test-results/visual/markets-360.png',
      fullPage: true,
    });

    // Open proposal via card title link (no flagship Start making CTA).
    await page
      .locator('.app-markets h3 a')
      .filter({ hasText: /Editable|提案/i })
      .first()
      .click();
    await expect(page).toHaveURL(/\/crews\/official\.structured-pdf-studio/);

    expect(
      errors.filter((e) => !/favicon|ResizeObserver/i.test(e)),
      `console: ${errors.join('\n')}`,
    ).toEqual([]);
  });

  test('desktop: twelve cards; proposal detail; Snow live on Markets', async ({
    page,
    request,
    context,
  }) => {
    await seedSession(request, context);
    const errors = attachConsoleGuard(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.goto('/app/markets');
    await expect(page.locator('.app-markets')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.app-markets h3')).toHaveCount(MARKETS_EXECUTABLE_COUNT);
    await expect(
      page.locator('.app-markets').getByRole('button', { name: /Start making|開始製作|开始制作/i }),
    ).toHaveCount(0);

    const markets = page.locator('.app-markets');
    await expect(markets.getByText(/→/).first()).toBeVisible();
    const marketsText = await markets.innerText();
    expect(marketsText).not.toMatch(UNPUBLISHED_STUB_RE);
    expect(marketsText).toMatch(/Honest Knowledge|誠實知識|知识简报/i);
    expect(marketsText).toMatch(/Document Intelligence|文件 Intelligence/i);
    expect(marketsText).toMatch(/Video Voice Enhancer|影片聲音增強器|视频声音增强器/i);
    expect(marketsText).toMatch(/Snow Scene|雪景短片/i);
    expect(marketsText).toMatch(/Crew Marketplace/i);

    const proposalImg = markets.locator('img[src*="proposal-preview"]');
    await expect(proposalImg.first()).toBeVisible();
    await expect
      .poll(async () => {
        return proposalImg.first().evaluate((el) => {
          const img = el as HTMLImageElement;
          return img.naturalWidth >= 640 && img.naturalHeight >= 360;
        });
      })
      .toBe(true);
    await page.screenshot({ path: 'test-results/visual/markets-desktop-proposal.png', fullPage: false });

    await page
      .locator('.app-markets h3 a')
      .filter({ hasText: /Editable|提案/i })
      .first()
      .click();
    await expect(page).toHaveURL(/\/crews\/official\.structured-pdf-studio/);
    await expect(page.locator('.app-crew-detail')).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByRole('button', { name: /Start run|Start making|開始製作|开始制作/i }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: /^(Edit|Clone|編輯|複製|编辑|复制)$/i }),
    ).toHaveCount(0);

    const detailText = await page.locator('.app-crew-detail').innerText();
    expect(detailText).not.toMatch(UNPUBLISHED_STUB_RE);
    expect(detailText).not.toMatch(/runware|openrouter|seedance|seedream/i);

    // Snow appears in Markets card titles after live PASS.
    await page.goto('/app/markets');
    await expect(page.locator('.app-markets h3')).toHaveCount(MARKETS_EXECUTABLE_COUNT);
    await expect(page.locator('.app-markets').getByText(/雪景短片|Snow Scene/i).first()).toBeVisible();
    await expect(
      page.locator('.app-markets img[src*="snow-scene-poster"], .app-markets img[src*="snow-scene-sample"]')
        .first(),
    ).toBeVisible();

    expect(errors.filter((e) => !/favicon|ResizeObserver/i.test(e))).toEqual([]);
  });

  test('proposal detail: live DOCX preview + honest caption; no provider leak', async ({
    page,
    request,
    context,
  }) => {
    await seedSession(request, context);
    const errors = attachConsoleGuard(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.goto('/crews/official.structured-pdf-studio');
    await expect(page.locator('.app-crew-detail')).toBeVisible({ timeout: 30_000 });

    const preview = page.locator('.app-crew-detail img[src*="proposal-preview"]');
    await expect(preview.first()).toBeVisible();
    await expect
      .poll(async () => {
        return preview.first().evaluate((el) => {
          const img = el as HTMLImageElement;
          return img.naturalWidth >= 640 && img.naturalHeight >= 360;
        });
      })
      .toBe(true);

    await expect(
      page
        .getByText(
          /文字摘錄|text extract|文字摘录|not a Word page|非 Word 頁面|非 Word 页面|Download editable DOCX|下載可編輯 DOCX|下载可编辑 DOCX/i,
        )
        .first(),
    ).toBeVisible();
    await expect(page.getByText(/no PDF reference|無 PDF|无 PDF/i).first()).toBeVisible();

    const download = page.locator('.app-crew-detail a[href*="proposal-sample.docx"]');
    await expect(download.first()).toBeVisible();
    await expect(download.first()).toHaveAttribute('download', '');

    const detailText = await page.locator('.app-crew-detail').innerText();
    expect(detailText).not.toMatch(/runware|openrouter|seedance|seedream|api[_-]?key/i);

    await page.screenshot({ path: 'test-results/visual/proposal-detail-desktop.png', fullPage: true });
    await page.setViewportSize({ width: 360, height: 740 });
    await page.screenshot({ path: 'test-results/visual/proposal-detail-360.png', fullPage: true });

    expect(errors.filter((e) => !/favicon|ResizeObserver/i.test(e))).toEqual([]);
  });

  test('idea-to-video detail: playable MP4 sample + download; silent caption; no Edit/Clone', async ({
    page,
    request,
    context,
  }) => {
    await seedSession(request, context);
    const errors = attachConsoleGuard(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.goto('/crews/official.idea-to-video-concept');
    await expect(page.locator('.app-crew-detail')).toBeVisible({ timeout: 30_000 });

    const video = page.locator('.app-crew-detail video[src*="idea-to-video-concept.mp4"]');
    await expect(video.first()).toBeVisible({ timeout: 15_000 });
    await expect(video.first()).toHaveAttribute('controls', '');
    await expect(
      page.locator('.app-crew-detail img[src*="idea-to-video-concept.mp4"]'),
    ).toHaveCount(0);

    await expect(page.getByText(/Silent preview|無聲預覽|无声预览/i).first()).toBeVisible();
    const mp4Download = page.locator('.app-crew-detail a[href*="idea-to-video-concept.mp4"]');
    await expect(mp4Download.first()).toBeVisible();
    await expect(mp4Download.first()).toHaveAttribute('download', '');

    await expect(
      page.getByRole('button', { name: /^(Edit|Clone|編輯|複製|编辑|复制)$/i }),
    ).toHaveCount(0);

    const detailText = await page.locator('.app-crew-detail').innerText();
    expect(detailText).not.toMatch(/runware|openrouter|seedance|seedream|api[_-]?key/i);
    expect(detailText).not.toMatch(UNPUBLISHED_STUB_RE);

    await page.screenshot({ path: 'test-results/visual/idea-detail-desktop.png', fullPage: true });

    expect(errors.filter((e) => !/favicon|ResizeObserver/i.test(e))).toEqual([]);
  });

  test('short-video-mux detail: playable muxed MP4 with audio claim; not silent; Run input video', async ({
    page,
    request,
    context,
  }) => {
    await seedSession(request, context);
    const errors = attachConsoleGuard(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.goto('/crews/official.short-video-mux');
    await expect(page.locator('.app-crew-detail')).toBeVisible({ timeout: 30_000 });

    const video = page.locator('.app-crew-detail video[src*="short-video-mux.mp4"]');
    await expect(video.first()).toBeVisible({ timeout: 15_000 });
    await expect(video.first()).toHaveAttribute('controls', '');
    await expect(page.locator('.app-crew-detail video[poster*="short-video-mux-poster"]')).toHaveCount(
      1,
    );

    const detailText = await page.locator('.app-crew-detail').innerText();
    expect(detailText).not.toMatch(/Silent preview|無聲預覽|无声预览/i);
    expect(detailText).toMatch(/audio|音訊|音频|BGM|mux|後處理|后处理/i);
    expect(detailText).not.toMatch(/runware|openrouter|seedance|seedream|api[_-]?key/i);

    const mp4Download = page.locator('.app-crew-detail a[href*="short-video-mux.mp4"]');
    await expect(mp4Download.first()).toBeVisible();

    await page.getByRole('button', { name: /Start run|Start making|開始製作|开始制作/i }).click();
    await expect(page).toHaveURL(/\/app\/chats\/chat_/);
    await expect(page.locator('.ref-chat-context')).toContainText('official.short-video-mux');
    await expect(page.locator('.ref-chat-message-ai')).toContainText(
      /provide the (Short )?(MP4|Video)|請提供.*(短片|MP4)|请提供.*(短片|MP4)/i,
    );

    expect(errors.filter((e) => !/favicon|ResizeObserver/i.test(e))).toEqual([]);
  });

  test('snow-scene detail: playable MP4 with BGM; Run input photo', async ({
    page,
    request,
    context,
  }) => {
    await seedSession(request, context);
    const errors = attachConsoleGuard(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.goto('/crews/official.snow-scene-short');
    await expect(page.locator('.app-crew-detail')).toBeVisible({ timeout: 30_000 });

    const video = page.locator('.app-crew-detail video[src*="snow-scene-sample.mp4"]');
    await expect(video.first()).toBeVisible({ timeout: 15_000 });
    await expect(video.first()).toHaveAttribute('controls', '');
    await expect(page.locator('.app-crew-detail video[poster*="snow-scene-poster"]')).toHaveCount(1);

    const detailText = await page.locator('.app-crew-detail').innerText();
    expect(detailText).not.toMatch(/Silent preview|無聲預覽|无声预览/i);
    expect(detailText).not.toMatch(/runware|openrouter|seedance|seedream|api[_-]?key/i);
    expect(detailText).toMatch(/face lock|鎖臉|锁脸/i);

    const mp4Download = page.locator('.app-crew-detail a[href*="snow-scene-sample.mp4"]');
    await expect(mp4Download.first()).toBeVisible();

    await page.getByRole('button', { name: /Start run|Start making|開始製作|开始制作/i }).click();
    await expect(page).toHaveURL(/\/app\/chats\/chat_/);
    await expect(page.locator('.ref-chat-context')).toContainText('official.snow-scene-short');
    await expect(page.locator('.ref-chat-message-ai')).toContainText(
      /provide the (Reference )?Photo|請提供(參考)?照片|请提供(参考)?照片/i,
    );

    expect(errors.filter((e) => !/favicon|ResizeObserver/i.test(e))).toEqual([]);
  });
});
