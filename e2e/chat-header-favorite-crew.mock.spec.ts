/**
 * Chat header / menu / Favorite Crew — mock Playwright (390 + 1440).
 * Uses isolated fixture chats; never deletes the user's historical session URL.
 */
import { test, expect, type ConsoleMessage } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { API_BASE, WEB_BASE, loginViaTestSession } from './helpers';

const OUT_DIR = resolve(process.cwd(), 'test-results');

function attachConsoleGuard(page: import('@playwright/test').Page) {
  const errors: string[] = [];
  page.on('console', (msg: ConsoleMessage) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(String(err)));
  return errors;
}

const SESSION = {
  id: 'chat_header_fixture',
  title: 'Fixture PDF Crew Plan Title That Is Long Enough To Ellipsis',
  status: 'active',
  pinned: false,
  crew_ref: 'crew_fav_fixture',
  last_message_at: new Date().toISOString(),
  message_count: 2,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  output_mime_type: 'application/pdf',
  expected_output_type: 'pdf',
};

const CREW = {
  id: 'crew_fav_fixture',
  slug: 'user.fixture-pdf',
  title: 'Fixture PDF Crew',
  description: 'test',
  icon: '📄',
  visibility: 'private',
  status: 'published',
  step_count: 1,
  steps: [
    {
      id: 'step-1',
      step_order: 1,
      worker_ref: 'worker_opaque_1',
      role_label: 'Writer',
      prompt: 'Write',
    },
  ],
  is_favorite: false,
  favorited_at: null,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

async function installMocks(page: import('@playwright/test').Page) {
  let favorite = false;
  let deleted = false;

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
          sessions: deleted ? [] : [{ ...SESSION, crew_ref: CREW.id }],
        },
      }),
    });
  });

  await page.route(`**/v1/chats/${SESSION.id}`, async (route) => {
    const method = route.request().method();
    if (method === 'DELETE') {
      deleted = true;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: { deleted: true } }),
      });
      return;
    }
    if (method === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            session: { ...SESSION, crew_ref: CREW.id },
            messages: [
              {
                id: 'msg_user',
                role: 'user',
                content: 'Make a PDF',
                created_at: new Date().toISOString(),
                seq: 1,
              },
              {
                id: 'msg_ai',
                role: 'assistant',
                content: 'Here is a crew plan.',
                created_at: new Date().toISOString(),
                seq: 2,
                planner_result: {
                  kind: 'crew_plan',
                  crew_id: CREW.id,
                  title: CREW.title,
                  summary: 'PDF crew',
                  steps: CREW.steps,
                },
              },
            ],
          },
        }),
      });
      return;
    }
    await route.continue();
  });

  await page.route('**/v1/my-crews', async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          crews: [
            {
              ...CREW,
              is_favorite: favorite,
              favorited_at: favorite ? '2026-08-01T12:00:00.000Z' : null,
              steps: undefined,
            },
            {
              id: 'crew_other',
              slug: 'user.other',
              title: 'Other Crew',
              description: '',
              icon: '🎬',
              visibility: 'private',
              status: 'draft',
              step_count: 0,
              is_favorite: false,
              favorited_at: null,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            },
          ],
        },
      }),
    });
  });

  await page.route(`**/v1/my-crews/${CREW.id}`, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          ...CREW,
          is_favorite: favorite,
          favorited_at: favorite ? '2026-08-01T12:00:00.000Z' : null,
        },
      }),
    });
  });

  await page.route(`**/v1/my-crews/${CREW.id}/favorite`, async (route) => {
    const method = route.request().method();
    if (method === 'PUT') favorite = true;
    if (method === 'DELETE') favorite = false;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          ...CREW,
          is_favorite: favorite,
          favorited_at: favorite ? '2026-08-01T12:00:00.000Z' : null,
        },
      }),
    });
  });
}

test.describe('Chat header favorite crew UX', () => {
  test('390×844: header icon/title, menu, favorite, edit, delete cancel/confirm', async ({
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
    await installMocks(page);

    // Seed local chat cache so title/crew/icon resolve without waiting on hydrate races.
    await page.addInitScript((payload) => {
      localStorage.setItem(
        'btai.chatSessions.v1',
        JSON.stringify({
          sessions: [
            {
              id: payload.id,
              title: payload.title,
              pinned: false,
              status: 'ongoing',
              crewId: payload.crewId,
              crewTitle: payload.crewTitle,
              cursorSeq: 2,
              updatedAt: new Date().toISOString(),
              lastMessageAt: new Date().toISOString(),
              messages: [],
              outputMimeType: payload.outputMimeType,
              expectedOutputType: payload.expectedOutputType,
            },
          ],
        }),
      );
    }, {
      id: SESSION.id,
      title: SESSION.title,
      crewId: CREW.id,
      crewTitle: CREW.title,
      outputMimeType: SESSION.output_mime_type,
      expectedOutputType: SESSION.expected_output_type,
    });

    await page.goto(`${WEB_BASE}/app/chats/${SESSION.id}`);
    await expect(page.locator('#ai-chat-title')).toHaveText(SESSION.title);
    await expect(page.getByTestId('chat-header-file-icon')).toHaveAttribute(
      'src',
      '/file-icons/pdf.svg',
    );
    await page.screenshot({
      path: resolve(OUT_DIR, 'chat-header-favorite-crew-mobile-header-after.png'),
      fullPage: true,
    });

    await page.getByTestId('chat-header-menu-btn').click();
    await expect(page.getByTestId('chat-header-menu')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('chat-header-menu')).toHaveCount(0);

    await page.getByTestId('chat-header-menu-btn').click();
    await page.getByTestId('chat-menu-favorite').click();
    await expect(page.getByTestId('chat-menu-favorite')).toContainText(/Remove|取消/i);
    await page.keyboard.press('Escape');

    await page.getByTestId('chat-header-menu-btn').click();
    await page.getByTestId('chat-menu-edit-crew').click();
    await expect(page).toHaveURL(new RegExp(`/app/mycrews/${CREW.id}`));
    await page.goto(`${WEB_BASE}/app/mycrews`);
    await expect(page.getByTestId('mycrews-fav-section')).toBeVisible();
    await expect(page.getByTestId('mycrews-fav-section')).toContainText(/Fav Crew|收藏 Crew/);
    await page.screenshot({
      path: resolve(OUT_DIR, 'chat-header-favorite-crew-mobile-fav-section-after.png'),
      fullPage: true,
    });

    await page.goto(`${WEB_BASE}/app/chats/${SESSION.id}`);
    await page.getByTestId('chat-header-menu-btn').click();
    await page.getByTestId('chat-menu-delete').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('button', { name: /Cancel|取消/i }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/app/chats/${SESSION.id}`));

    await page.getByTestId('chat-header-menu-btn').click();
    await page.getByTestId('chat-menu-delete').click();
    await page.getByTestId('delete-chat-confirm').click();
    await expect(page).toHaveURL(/\/app\/chats\/?$/);

    await page.screenshot({
      path: resolve(OUT_DIR, 'chat-header-favorite-crew-mobile-after.png'),
      fullPage: true,
    });

    expect(errors.filter((e) => !/favicon|ResizeObserver|unique \"key\"|Failed to load resource/i.test(e))).toEqual([]);
  });

  test('1440×900: desktop header smoke', async ({ page, request, context }) => {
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
    await page.setViewportSize({ width: 1440, height: 900 });
    await installMocks(page);
    await page.addInitScript((payload) => {
      localStorage.setItem(
        'btai.chatSessions.v1',
        JSON.stringify({
          sessions: [
            {
              id: payload.id,
              title: payload.title,
              pinned: false,
              status: 'ongoing',
              crewId: payload.crewId,
              crewTitle: payload.crewTitle,
              cursorSeq: 2,
              updatedAt: new Date().toISOString(),
              lastMessageAt: new Date().toISOString(),
              messages: [],
              outputMimeType: payload.outputMimeType,
              expectedOutputType: payload.expectedOutputType,
            },
          ],
        }),
      );
    }, {
      id: SESSION.id,
      title: SESSION.title,
      crewId: CREW.id,
      crewTitle: CREW.title,
      outputMimeType: SESSION.output_mime_type,
      expectedOutputType: SESSION.expected_output_type,
    });

    await page.goto(`${WEB_BASE}/app/chats/${SESSION.id}`);
    await expect(page.getByTestId('chat-header-file-icon')).toHaveAttribute(
      'src',
      '/file-icons/pdf.svg',
    );
    await expect(page.locator('#ai-chat-title')).toHaveText(SESSION.title);
    await page.screenshot({
      path: resolve(OUT_DIR, 'chat-header-favorite-crew-desktop-after.png'),
      fullPage: true,
    });
    expect(errors.filter((e) => !/favicon|ResizeObserver|unique \"key\"|Failed to load resource/i.test(e))).toEqual([]);
  });
});
