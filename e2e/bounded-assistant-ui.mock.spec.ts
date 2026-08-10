import { expect, test, type ConsoleMessage, type Page } from '@playwright/test';
import { loginViaTestSession } from './helpers';

function guardConsole(page: Page) {
  const errors: string[] = [];
  page.on('console', (message: ConsoleMessage) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(String(error)));
  return errors;
}

function filterBenignConsoleErrors(errors: string[]) {
  return errors.filter((error) => !/favicon|ResizeObserver/i.test(error));
}

const SESSION_ID = 'chat_build_cta_ui';

const readySessionMessages = [
  {
    id: 'user_1',
    session_id: SESSION_ID,
    role: 'user',
    content: 'Create an editable launch proposal',
    client_message_id: null,
    planner_result: null,
    seq: 1,
    created_at: new Date().toISOString(),
  },
  {
    id: 'assistant_2',
    session_id: SESSION_ID,
    role: 'assistant',
    content: 'Requirements look complete.',
    client_message_id: null,
    planner_result: {
      kind: 'no_match',
      summary: 'Editable launch proposal DOCX',
      build_crew_cta: true,
    },
    seq: 2,
    created_at: new Date().toISOString(),
  },
];

const MOCK_CREW = {
  id: 'crew_mock_1',
  slug: 'user.launch-proposal',
  title: 'Launch proposal crew',
  description: 'Drafted',
  icon: '📝',
  visibility: 'private',
  status: 'draft',
  step_count: 2,
  is_favorite: false,
  favorited_at: null,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  steps: [
    {
      step_order: 1,
      worker_ref: 'wkr_writer',
      role_label: 'Writer',
      reads: ['user_input'],
      writes: ['step_1_output'],
    },
    {
      step_order: 2,
      worker_ref: 'wkr_assembler',
      role_label: 'Document Assembler',
      reads: ['step_1_output'],
      writes: ['step_2_output'],
    },
  ],
};

async function mockReadyBuildCrewChat(page: Page, options?: { buildDelayMs?: number }) {
  const buildDelayMs = options?.buildDelayMs ?? 450;
  let buildCrewSeen = 0;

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
              id: SESSION_ID,
              title: 'Launch proposal',
              status: 'active',
              pinned: false,
              crew_ref: null,
              last_message_at: new Date().toISOString(),
              message_count: 2,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
              run_context: null,
            },
          ],
        },
      }),
    });
  });

  await page.route(`**/v1/chats/${SESSION_ID}*`, async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            id: SESSION_ID,
            title: 'Launch proposal',
            status: 'active',
            pinned: false,
            crew_ref: null,
            last_message_at: new Date().toISOString(),
            message_count: 2,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            run_context: null,
            messages: readySessionMessages,
            cursor_seq: 2,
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
          crews: [{ ...MOCK_CREW, steps: undefined }],
        },
      }),
    });
  });

  await page.route(`**/v1/my-crews/${MOCK_CREW.id}`, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: MOCK_CREW }),
    });
  });

  await page.route('**/v1/quotes', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.continue();
      return;
    }
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          id: 'quote_mock_1',
          source_type: 'crew',
          source_id: 'crew_mock_1',
          estimated_credits: 1200,
          max_reserved_credits: 1500,
          expires_at: expiresAt,
          status: 'open',
          created_at: new Date().toISOString(),
        },
      }),
    });
  });

  await page.route('**/actions/build-crew', async (route) => {
    buildCrewSeen += 1;
    await new Promise((resolve) => setTimeout(resolve, buildDelayMs));
    const now = new Date().toISOString();
    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          crew_id: 'crew_mock_1',
          crew: {
            id: 'crew_mock_1',
            title: 'Launch proposal crew',
            description: 'Drafted',
            visibility: 'private',
            steps: [
              {
                step_order: 1,
                worker_ref: 'wkr_writer',
                role_label: 'Writer',
                reads: ['user_input'],
                writes: ['step_1_output'],
              },
              {
                step_order: 2,
                worker_ref: 'wkr_assembler',
                role_label: 'Document Assembler',
                reads: ['step_1_output'],
                writes: ['step_2_output'],
              },
            ],
          },
          session: {
            id: SESSION_ID,
            title: 'Launch proposal',
            status: 'active',
            pinned: false,
            crew_ref: 'crew_mock_1',
            last_message_at: now,
            message_count: 3,
            created_at: now,
            updated_at: now,
          },
          assistant_message: {
            id: 'assistant_plan',
            session_id: SESSION_ID,
            role: 'assistant',
            content: 'Crew ready.',
            client_message_id: null,
            planner_result: {
              kind: 'crew_plan',
              crew_id: 'crew_mock_1',
              title: 'Launch proposal crew',
              summary: 'Writer then assembler',
              steps: [
                {
                  worker_ref: 'wkr_writer',
                  role_label: 'Writer',
                  display_summary: 'Draft launch proposal',
                  reads: ['user_input'],
                  writes: ['step_1_output'],
                },
                {
                  worker_ref: 'wkr_assembler',
                  role_label: 'Document Assembler',
                  display_summary: 'Assemble DOCX',
                  reads: ['step_1_output'],
                  writes: ['step_2_output'],
                },
              ],
              build_crew_cta: false,
              estimated_credits: 1200,
            },
            seq: 3,
            created_at: now,
          },
        },
      }),
    });
  });

  return {
    getBuildCrewSeen: () => buildCrewSeen,
  };
}

test.describe('Bounded Assistant consumer recovery', () => {
  test.beforeEach(async ({ request, context }) => {
    await loginViaTestSession(request, context);
  });

  test('ready → build-crew CTA → skeleton → crew plan on desktop', async ({ page }) => {
    const errors = guardConsole(page);
    const mocks = await mockReadyBuildCrewChat(page);

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`/app/chats/${SESSION_ID}`);

    await expect(page.getByTestId('understanding-confirmation-card')).toHaveCount(0);

    const cta = page.getByTestId('build-crew-cta');
    await expect(cta).toBeVisible();
    await expect(cta).toContainText(/建立 Crew|Build Crew/);
    const box = await cta.boundingBox();
    expect((box?.height ?? 0)).toBeGreaterThanOrEqual(44);

    const buildResponse = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' && response.url().includes('/actions/build-crew'),
    );
    await cta.click();
    await expect(page.getByTestId('crew-build-skeleton')).toBeVisible();
    await buildResponse;
    expect(mocks.getBuildCrewSeen()).toBe(1);

    await expect(page.getByTestId('crew-plan-card')).toBeVisible();
    await expect(page.getByTestId('build-crew-cta')).toHaveCount(0);
    await expect(page.getByTestId('crew-build-skeleton')).toHaveCount(0);

    const bodyText = (await page.textContent('body')) ?? '';
    expect(bodyText).not.toMatch(/contract_hash|openrouter|runware|deepseek/i);
    expect(bodyText.replace(/mock providers/i, '')).not.toMatch(/provider/i);

    await page.screenshot({
      path: 'test-results/bounded-assistant-build-crew-desktop.png',
      fullPage: true,
    });
    expect(filterBenignConsoleErrors(errors)).toEqual([]);
  });

  test('zh-CN locale shows build labels and mobile touch targets without overflow', async ({
    page,
  }) => {
    const errors = guardConsole(page);
    await mockReadyBuildCrewChat(page, { buildDelayMs: 400 });

    await page.addInitScript(() => {
      localStorage.setItem('btai_locale', 'zh-CN');
    });
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(`/app/chats/${SESSION_ID}`);

    const cta = page.getByTestId('build-crew-cta');
    await expect(cta).toBeVisible();
    await expect(cta).toContainText('建立 Crew');
    expect((await cta.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
      true,
    );

    const buildResponse = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' && response.url().includes('/actions/build-crew'),
    );
    await cta.click();
    await expect(page.getByTestId('crew-build-skeleton')).toBeVisible();
    await expect(page.getByTestId('crew-build-skeleton')).toContainText('正在安排 Crew');
    await buildResponse;

    await expect(page.getByTestId('crew-plan-card')).toBeVisible();
    await expect(page.getByTestId('crew-build-skeleton')).toHaveCount(0);
    expect(filterBenignConsoleErrors(errors)).toEqual([]);
  });

  test('double-click build-crew sends only one POST', async ({ page }) => {
    const mocks = await mockReadyBuildCrewChat(page, { buildDelayMs: 500 });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`/app/chats/${SESSION_ID}`);

    const cta = page.getByTestId('build-crew-cta');
    await expect(cta).toBeVisible();
    const buildResponse = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' && response.url().includes('/actions/build-crew'),
    );
    await cta.dblclick();
    await expect(page.getByTestId('crew-build-skeleton')).toBeVisible();
    await buildResponse;
    await expect(page.getByTestId('crew-plan-card')).toBeVisible();
    expect(mocks.getBuildCrewSeen()).toBe(1);
  });

  test('renders NEEDS_REQUOTE without overflow on mobile', async ({ page }) => {
    const errors = guardConsole(page);
    const taskId = '123e4567-e89b-42d3-a456-426614174000';
    await page.route(`**/v1/tasks/${taskId}`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            id: taskId,
            crew_id: 'official.structured-pdf-studio',
            crew_title: 'Editable proposal',
            status: 'failed',
            error_code: 'WORKER_GEO_UNAVAILABLE',
            error_message: 'internal provider route unavailable',
            failure_envelope: {
              error_code: 'WORKER_GEO_UNAVAILABLE',
              failure_kind: 'NEEDS_REQUOTE',
              needs_requote: true,
              retryable: false,
              failed_step_order: 2,
              failed_worker_ref: 'internal.worker.ref',
              completed_artifact_ids: ['artifact_checkpoint'],
              recovery_choices: ['retry_same', 'edit_requirement'],
            },
            checkpoints: [
              {
                step_order: 1,
                worker_ref: 'internal.worker.ref',
                artifact_id: 'artifact_checkpoint',
                mime: 'text/markdown',
              },
            ],
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            steps: [
              {
                id: 'step_1',
                step_order: 1,
                worker_id: 'Writer',
                status: 'succeeded',
              },
              {
                id: 'step_2',
                step_order: 2,
                worker_id: 'Document assembler',
                status: 'failed',
              },
            ],
            output_artifact_ids: [],
          },
        }),
      });
    });

    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(`/tasks/${taskId}`);
    const panel = page.getByTestId('needs-requote-panel');
    await expect(panel).toBeVisible();
    await expect(panel).toContainText(/需要新的 Quote|A new Quote is required/);
    await expect(panel.getByRole('button')).toHaveCount(3);
    for (const button of await panel.getByRole('button').all()) {
      expect((await button.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
      true,
    );
    expect((await panel.textContent()) ?? '').not.toMatch(
      /internal\.worker|provider route|openrouter|runware|deepseek/i,
    );
    await page.screenshot({
      path: 'test-results/bounded-assistant-needs-requote-mobile.png',
      fullPage: true,
    });
    expect(filterBenignConsoleErrors(errors)).toEqual([]);
  });
});
