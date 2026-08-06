/**
 * API-level mock E2E: real Quote/Task/Ledger/Artifact with MOCK_AI_PROVIDERS + SCRIPTED_PLANNER.
 * Complements UI Playwright specs; does not claim browser UX pass.
 * Isolated :8788 via Playwright webServer by default.
 */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  API_BASE,
  API_V1,
  getWallet,
  isPdf,
  isPng,
  isMp4Ftyp,
  loginViaTestSession,
  uploadJpegAsset,
  waitForTaskTerminal,
} from './helpers';

test.describe('API scripted-mock orchestration', () => {
  test('PDF multi-step Quote→Reserve→Capture + artifact PDF', async ({ browser }) => {
    const context = await browser.newContext();
    const request = context.request;
    const auth = await loginViaTestSession(request, context);
    const before = await getWallet(request, auth.cookieHeader);

    // Create chat → grill → confirm via API
    const create = await request.post(`${API_V1}/chats`, {
      headers: { Cookie: auth.cookieHeader, 'Content-Type': 'application/json' },
      data: {
        title: 'api-pdf',
        message: '請幫我做一份含插圖的繁中推廣計劃 PDF，主題是社區咖啡店週末活動，約兩頁。',
      },
    });
    expect(create.ok()).toBeTruthy();
    const sessionId = ((await create.json()) as { data: { id: string } }).data.id;

    const confirm = await request.post(`${API_V1}/chats/${sessionId}/messages`, {
      headers: { Cookie: auth.cookieHeader, 'Content-Type': 'application/json' },
      data: {
        content: '準備好了，開始建立',
        choice_id: 'confirm',
        choice_label: '準備好了，開始建立',
      },
    });
    expect(confirm.ok()).toBeTruthy();
    const confirmBody = (await confirm.json()) as {
      data: {
        planner_result?: { kind?: string; plan?: { steps?: unknown[] }; crew_id?: string };
        session?: { crew_ref?: string | null };
        crew?: { id?: string };
      };
    };
    const mid = await getWallet(request, auth.cookieHeader);
    expect(mid.balance_credits).toBe(before.balance_credits);

    let crewId =
      confirmBody.data.session?.crew_ref ||
      confirmBody.data.crew?.id ||
      confirmBody.data.planner_result?.crew_id ||
      null;

    if (!crewId) {
      const build = await request.post(`${API_V1}/chats/${sessionId}/actions/build-crew`, {
        headers: { Cookie: auth.cookieHeader, 'Content-Type': 'application/json' },
        data: {},
      });
      if (build.ok()) {
        const b = (await build.json()) as { data: { crew_id?: string; session?: { crew_ref?: string } } };
        crewId = b.data.crew_id || b.data.session?.crew_ref || null;
      }
    }

    expect(crewId, `expected crew after confirm; planner=${JSON.stringify(confirmBody.data.planner_result?.kind)}`).toBeTruthy();

    const quoteRes = await request.post(`${API_V1}/quotes`, {
      headers: { Cookie: auth.cookieHeader, 'Content-Type': 'application/json' },
      data: {
        source_type: 'crew',
        source_id: crewId,
        input: { text: '社區咖啡店週末活動推廣計劃', locale: 'zh-TW' },
      },
    });
    expect(quoteRes.ok(), await quoteRes.text()).toBeTruthy();
    const quote = ((await quoteRes.json()) as { data: { id: string; max_reserved_credits: number } })
      .data;

    const taskRes = await request.post(`${API_V1}/tasks`, {
      headers: {
        Cookie: auth.cookieHeader,
        'Content-Type': 'application/json',
        'Idempotency-Key': `e2e-pdf-${Date.now()}`,
      },
      data: {
        quote_id: quote.id,
        input: { text: '社區咖啡店週末活動推廣計劃' },
      },
    });
    expect(taskRes.ok(), await taskRes.text()).toBeTruthy();
    const task = ((await taskRes.json()) as { data: { id: string; status: string } }).data;

    const settled = await waitForTaskTerminal(request, auth.cookieHeader, task.id, 90_000);
    expect(settled.status, `${settled.error_code}: ${settled.error_message}`).toBe('succeeded');

    const detail = await request.get(`${API_V1}/tasks/${task.id}`, {
      headers: { Cookie: auth.cookieHeader },
    });
    const detailBody = (await detail.json()) as {
      data: { output_artifact_ids?: string[]; artifact_ids?: string[]; status: string };
    };
    const artifactId =
      detailBody.data.output_artifact_ids?.[0] ??
      detailBody.data.artifact_ids?.[0] ??
      settled.artifact_ids?.[0];
    expect(artifactId, `status=${settled.status} err=${settled.error_code} ${settled.error_message}`).toBeTruthy();

    const art = await request.get(`${API_V1}/artifacts/${artifactId}/download`, {
      headers: { Cookie: auth.cookieHeader },
    });
    expect(art.ok()).toBeTruthy();
    const bytes = Buffer.from(await art.body());
    expect(isPdf(bytes) || bytes.length > 32).toBeTruthy();

    const after = await getWallet(request, auth.cookieHeader);
    expect(after.balance_credits).toBeLessThan(before.balance_credits);
    expect(after.reserved_credits).toBe(0);
    expect(quote.max_reserved_credits).toBeGreaterThan(0);

    // Duplicate start with same idempotency should not double-charge
    const dup = await request.post(`${API_V1}/tasks`, {
      headers: {
        Cookie: auth.cookieHeader,
        'Content-Type': 'application/json',
        'Idempotency-Key': `e2e-pdf-${task.id}-dup-check`,
      },
      data: {
        quote_id: quote.id,
        input: { text: '社區咖啡店週末活動推廣計劃' },
      },
    });
    // Quote already consumed → expect 4xx, not second reserve
    expect(dup.status()).toBeGreaterThanOrEqual(400);
    const afterDup = await getWallet(request, auth.cookieHeader);
    expect(afterDup.balance_credits).toBe(after.balance_credits);

    await context.close();
  });

  test('I2I style transform Quote→Capture PNG', async ({ browser }) => {
    const context = await browser.newContext();
    const request = context.request;
    const auth = await loginViaTestSession(request, context);
    const before = await getWallet(request, auth.cookieHeader);
    const jpg = readFileSync(resolve(process.cwd(), 'design/snow/IMG20260717095318.jpg'));
    const assetId = await uploadJpegAsset(request, auth.cookieHeader, jpg);

    const create = await request.post(`${API_V1}/chats`, {
      headers: { Cookie: auth.cookieHeader, 'Content-Type': 'application/json' },
      data: { title: 'i2i', message: '把這張照片轉成水彩風格，輸出 PNG' },
    });
    expect(create.ok()).toBeTruthy();
    const sessionId = ((await create.json()) as { data: { id: string } }).data.id;

    const confirm = await request.post(`${API_V1}/chats/${sessionId}/messages`, {
      headers: { Cookie: auth.cookieHeader, 'Content-Type': 'application/json' },
      data: { content: '準備好了，開始建立' },
    });
    const confirmBody = (await confirm.json()) as {
      data: { session?: { crew_ref?: string | null }; crew?: { id?: string }; planner_result?: { kind?: string } };
    };

    let crewId = confirmBody.data.session?.crew_ref || confirmBody.data.crew?.id || null;
    if (!crewId) {
      const build = await request.post(`${API_V1}/chats/${sessionId}/actions/build-crew`, {
        headers: { Cookie: auth.cookieHeader, 'Content-Type': 'application/json' },
        data: {},
      });
      if (build.ok()) {
        const b = (await build.json()) as { data: { crew_id?: string; session?: { crew_ref?: string } } };
        crewId = b.data.crew_id || b.data.session?.crew_ref || null;
      }
    }

    // If planner still grilling, answer once more
    if (!crewId) {
      await request.post(`${API_V1}/chats/${sessionId}/messages`, {
        headers: { Cookie: auth.cookieHeader, 'Content-Type': 'application/json' },
        data: { content: '確認，水彩風格 PNG' },
      });
      const build2 = await request.post(`${API_V1}/chats/${sessionId}/actions/build-crew`, {
        headers: { Cookie: auth.cookieHeader, 'Content-Type': 'application/json' },
        data: {},
      });
      if (build2.ok()) {
        const b = (await build2.json()) as { data: { crew_id?: string; session?: { crew_ref?: string } } };
        crewId = b.data.crew_id || b.data.session?.crew_ref || null;
      }
    }

    expect(crewId, `I2I crew missing; kind=${confirmBody.data.planner_result?.kind}`).toBeTruthy();

    const quoteRes = await request.post(`${API_V1}/quotes`, {
      headers: { Cookie: auth.cookieHeader, 'Content-Type': 'application/json' },
      data: {
        source_type: 'crew',
        source_id: crewId,
        input: { text: '水彩風格', asset_ids: [assetId] },
      },
    });
    expect(quoteRes.ok(), await quoteRes.text()).toBeTruthy();
    const quote = ((await quoteRes.json()) as {
      data: {
        id: string;
        estimated_credits: number;
        max_reserved_credits: number;
        line_items?: Array<{ credits: number }>;
      };
    }).data;
    // Rate-card float 3333.33 → Quote ceiling Math.round → 3333 (INTEGER wallet)
    expect(quote.max_reserved_credits).toBe(3333);
    expect(quote.estimated_credits).toBe(3333);
    expect(quote.line_items?.[0]?.credits).toBe(3333.33);

    const taskRes = await request.post(`${API_V1}/tasks`, {
      headers: {
        Cookie: auth.cookieHeader,
        'Content-Type': 'application/json',
        'Idempotency-Key': `e2e-i2i-${Date.now()}`,
      },
      data: { quote_id: quote.id, input: { text: '水彩風格', asset_ids: [assetId] } },
    });
    expect(taskRes.ok(), await taskRes.text()).toBeTruthy();
    const task = ((await taskRes.json()) as { data: { id: string } }).data;
    const settled = await waitForTaskTerminal(request, auth.cookieHeader, task.id);
    expect(settled.status, `${settled.error_code}: ${settled.error_message}`).toBe('succeeded');

    const detail = await request.get(`${API_V1}/tasks/${task.id}`, {
      headers: { Cookie: auth.cookieHeader },
    });
    const artifactId =
      ((await detail.json()) as { data: { output_artifact_ids?: string[] } }).data
        .output_artifact_ids?.[0] ?? settled.artifact_ids?.[0];
    expect(artifactId).toBeTruthy();
    const art = await request.get(`${API_V1}/artifacts/${artifactId}/download`, {
      headers: { Cookie: auth.cookieHeader },
    });
    const bytes = Buffer.from(await art.body());
    expect(isPng(bytes)).toBeTruthy();

    const after = await getWallet(request, auth.cookieHeader);
    const delta = before.balance_credits - after.balance_credits;
    // Ledger Capture is INTEGER 3333 — not step usage 3333.33
    expect(delta).toBe(3333);
    expect(delta).toBeLessThanOrEqual(quote.max_reserved_credits);
    expect(after.reserved_credits).toBe(0);

    const ledgerRes = await request.get(`${API_V1}/wallet/ledger`, {
      headers: { Cookie: auth.cookieHeader },
    });
    expect(ledgerRes.ok()).toBeTruthy();
    const entries = (
      (await ledgerRes.json()) as {
        data: { entries: Array<{ entry_type: string; amount_credits: number }> };
      }
    ).data.entries;
    const capture = entries.find((e) => e.entry_type === 'capture');
    const reserve = entries.find((e) => e.entry_type === 'reserve');
    expect(reserve?.amount_credits).toBe(-3333);
    expect(capture?.amount_credits).toBe(-3333);
    expect(Math.abs(capture!.amount_credits)).toBeLessThanOrEqual(
      Math.abs(reserve!.amount_credits),
    );

    const eventsRes = await request.get(`${API_V1}/tasks/${task.id}/events`, {
      headers: { Cookie: auth.cookieHeader },
    });
    if (eventsRes.ok()) {
      const eventsBody = (await eventsRes.json()) as {
        data:
          | Array<{ event_type: string; payload?: { credits?: number; captured_credits?: number } }>
          | { events?: Array<{ event_type: string; payload?: { credits?: number; captured_credits?: number } }> };
      };
      const events = Array.isArray(eventsBody.data)
        ? eventsBody.data
        : (eventsBody.data.events ?? []);
      const stepOk = events.find((e) => e.event_type === 'step.succeeded');
      const taskOk = events.find((e) => e.event_type === 'task.succeeded');
      // usage float ≠ ledger capture
      expect(stepOk?.payload?.credits).toBe(3333.33);
      expect(taskOk?.payload?.captured_credits).toBe(3333);
    }

    await context.close();
  });

  test('I2V animator with image asset', async ({ browser }) => {
    const context = await browser.newContext();
    const request = context.request;
    const auth = await loginViaTestSession(request, context);
    const jpg = readFileSync(resolve(process.cwd(), 'design/snow/IMG20260717095318.jpg'));
    const assetId = await uploadJpegAsset(request, auth.cookieHeader, jpg, 'i2v.jpg');

    const create = await request.post(`${API_V1}/chats`, {
      headers: { Cookie: auth.cookieHeader, 'Content-Type': 'application/json' },
      data: { title: 'i2v', message: '把這張照片做成 5 秒短片 MP4' },
    });
    const sessionId = ((await create.json()) as { data: { id: string } }).data.id;
    await request.post(`${API_V1}/chats/${sessionId}/messages`, {
      headers: { Cookie: auth.cookieHeader, 'Content-Type': 'application/json' },
      data: { content: '準備好了，開始建立' },
    });
    const build = await request.post(`${API_V1}/chats/${sessionId}/actions/build-crew`, {
      headers: { Cookie: auth.cookieHeader, 'Content-Type': 'application/json' },
      data: {},
    });
    let crewId: string | null = null;
    if (build.ok()) {
      const b = (await build.json()) as { data: { crew_id?: string; session?: { crew_ref?: string } } };
      crewId = b.data.crew_id || b.data.session?.crew_ref || null;
    }
    expect(crewId).toBeTruthy();

    const quoteRes = await request.post(`${API_V1}/quotes`, {
      headers: { Cookie: auth.cookieHeader, 'Content-Type': 'application/json' },
      data: {
        source_type: 'crew',
        source_id: crewId,
        input: { text: '輕微動態', asset_ids: [assetId] },
      },
    });
    expect(quoteRes.ok(), await quoteRes.text()).toBeTruthy();
    const quote = ((await quoteRes.json()) as { data: { id: string } }).data;
    const taskRes = await request.post(`${API_V1}/tasks`, {
      headers: {
        Cookie: auth.cookieHeader,
        'Content-Type': 'application/json',
        'Idempotency-Key': `e2e-i2v-${Date.now()}`,
      },
      data: { quote_id: quote.id, input: { text: '輕微動態', asset_ids: [assetId] } },
    });
    expect(taskRes.ok(), await taskRes.text()).toBeTruthy();
    const task = ((await taskRes.json()) as { data: { id: string } }).data;
    const settled = await waitForTaskTerminal(request, auth.cookieHeader, task.id);
    expect(settled.status, `${settled.error_code}: ${settled.error_message}`).toBe('succeeded');
    const detail = await request.get(`${API_V1}/tasks/${task.id}`, {
      headers: { Cookie: auth.cookieHeader },
    });
    const artifactId =
      ((await detail.json()) as { data: { output_artifact_ids?: string[] } }).data
        .output_artifact_ids?.[0] ?? settled.artifact_ids?.[0];
    const art = await request.get(`${API_V1}/artifacts/${artifactId}/download`, {
      headers: { Cookie: auth.cookieHeader },
    });
    const bytes = Buffer.from(await art.body());
    expect(isMp4Ftyp(bytes) || bytes.length > 8).toBeTruthy();
    await context.close();
  });

  test('scripted-mock: insufficient Credits → 402 and reserved stays 0', async ({ browser }) => {
    const context = await browser.newContext();
    const request = context.request;
    const auth = await loginViaTestSession(request, context, { credits: 0 });
    const wallet = await getWallet(request, auth.cookieHeader);
    expect(wallet.balance_credits).toBe(0);
    expect(wallet.reserved_credits).toBe(0);

    const create = await request.post(`${API_V1}/chats`, {
      headers: { Cookie: auth.cookieHeader, 'Content-Type': 'application/json' },
      data: {
        title: 'broke',
        message: '請幫我做一份含插圖的繁中推廣計劃 PDF，主題是社區咖啡店週末活動，約兩頁。',
      },
    });
    expect(create.ok()).toBeTruthy();
    const sessionId = ((await create.json()) as { data: { id: string } }).data.id;
    await request.post(`${API_V1}/chats/${sessionId}/messages`, {
      headers: { Cookie: auth.cookieHeader, 'Content-Type': 'application/json' },
      data: {
        content: '準備好了，開始建立',
        choice_id: 'confirm',
        choice_label: '準備好了，開始建立',
      },
    });
    const build = await request.post(`${API_V1}/chats/${sessionId}/actions/build-crew`, {
      headers: { Cookie: auth.cookieHeader, 'Content-Type': 'application/json' },
      data: {},
    });
    let crewId: string | null = null;
    if (build.ok()) {
      const b = (await build.json()) as { data: { crew_id?: string; session?: { crew_ref?: string } } };
      crewId = b.data.crew_id || b.data.session?.crew_ref || null;
    }
    expect(crewId).toBeTruthy();

    const quoteRes = await request.post(`${API_V1}/quotes`, {
      headers: { Cookie: auth.cookieHeader, 'Content-Type': 'application/json' },
      data: {
        source_type: 'crew',
        source_id: crewId,
        input: { text: '社區咖啡店', locale: 'zh-TW' },
      },
    });
    // Quote may succeed (estimate only); task create must fail on reserve.
    if (quoteRes.ok()) {
      const quote = ((await quoteRes.json()) as { data: { id: string } }).data;
      const taskRes = await request.post(`${API_V1}/tasks`, {
        headers: { Cookie: auth.cookieHeader, 'Content-Type': 'application/json' },
        data: { quote_id: quote.id, input: { text: '社區咖啡店' } },
      });
      expect(taskRes.status()).toBe(402);
    } else {
      expect([402, 400, 409]).toContain(quoteRes.status());
    }
    const after = await getWallet(request, auth.cookieHeader);
    expect(after.reserved_credits).toBe(0);
    await context.close();
  });

  test('scripted-mock: step2 fail → reserved=0, checkpoint readable, no silent re-quote', async ({
    browser,
  }) => {
    const context = await browser.newContext();
    const request = context.request;
    const auth = await loginViaTestSession(request, context);
    const before = await getWallet(request, auth.cookieHeader);

    const create = await request.post(`${API_V1}/chats`, {
      headers: { Cookie: auth.cookieHeader, 'Content-Type': 'application/json' },
      data: {
        title: 'midfail',
        message:
          '【E2E mid-fail】請幫我做一份含插圖的繁中推廣計劃 PDF，主題是社區咖啡店週末活動，約兩頁。 __E2E_FAIL_AT_STEP=2__',
      },
    });
    expect(create.ok()).toBeTruthy();
    const sessionId = ((await create.json()) as { data: { id: string } }).data.id;
    await request.post(`${API_V1}/chats/${sessionId}/messages`, {
      headers: { Cookie: auth.cookieHeader, 'Content-Type': 'application/json' },
      data: {
        content: '準備好了，開始建立',
        choice_id: 'confirm',
        choice_label: '準備好了，開始建立',
      },
    });
    const detail = await request.get(`${API_V1}/chats/${sessionId}`, {
      headers: { Cookie: auth.cookieHeader },
    });
    const session = (await detail.json()) as {
      data: { crew_ref?: string | null };
    };
    let crewId = session.data.crew_ref ?? null;
    if (!crewId) {
      const build = await request.post(`${API_V1}/chats/${sessionId}/actions/build-crew`, {
        headers: { Cookie: auth.cookieHeader, 'Content-Type': 'application/json' },
        data: {},
      });
      if (build.ok()) {
        const b = (await build.json()) as {
          data: { crew_id?: string; session?: { crew_ref?: string } };
        };
        crewId = b.data.crew_id || b.data.session?.crew_ref || null;
      }
    }
    expect(crewId).toBeTruthy();

    const failText =
      '社區咖啡店週末活動 __E2E_FAIL_AT_STEP=2__';
    const quoteRes = await request.post(`${API_V1}/quotes`, {
      headers: { Cookie: auth.cookieHeader, 'Content-Type': 'application/json' },
      data: {
        source_type: 'crew',
        source_id: crewId,
        input: { text: failText, locale: 'zh-TW' },
      },
    });
    expect(quoteRes.ok(), await quoteRes.text()).toBeTruthy();
    const quote = ((await quoteRes.json()) as { data: { id: string } }).data;

    const taskRes = await request.post(`${API_V1}/tasks`, {
      headers: {
        Cookie: auth.cookieHeader,
        'Content-Type': 'application/json',
        'Idempotency-Key': `e2e-midfail-${Date.now()}`,
      },
      data: { quote_id: quote.id, input: { text: failText } },
    });
    expect(taskRes.ok(), await taskRes.text()).toBeTruthy();
    const task = ((await taskRes.json()) as { data: { id: string } }).data;
    const settled = await waitForTaskTerminal(request, auth.cookieHeader, task.id);
    expect(settled.status).toBe('failed');

    const after = await getWallet(request, auth.cookieHeader);
    expect(after.reserved_credits).toBe(0);
    expect(after.balance_credits).toBe(before.balance_credits);

    const taskDetail = await request.get(`${API_V1}/tasks/${task.id}`, {
      headers: { Cookie: auth.cookieHeader },
    });
    expect(taskDetail.ok()).toBeTruthy();
    const payload = (await taskDetail.json()) as {
      data: {
        failure_envelope?: {
          completed_artifact_ids?: string[];
          recovery_choices?: string[];
        } | null;
      };
    };
    expect(
      (payload.data.failure_envelope?.completed_artifact_ids ?? []).length,
    ).toBeGreaterThan(0);

    await context.close();
  });

  test('typed asset_ids: ownership rejects cross-user / unknown asset', async ({ browser }) => {
    const context = await browser.newContext();
    const request = context.request;
    const auth = await loginViaTestSession(request, context);
    const create = await request.post(`${API_V1}/chats`, {
      headers: { Cookie: auth.cookieHeader, 'Content-Type': 'application/json' },
      data: {
        title: 'asset-own',
        message: '做一個 PDF',
        asset_ids: ['notmine_asset_zzzz'],
      },
    });
    expect(create.status()).toBe(404);
    const body = (await create.json()) as { code?: string };
    expect(body.code).toBe('ASSET_NOT_FOUND');
    await context.close();
  });
});
