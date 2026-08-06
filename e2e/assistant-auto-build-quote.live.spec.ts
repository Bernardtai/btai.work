/**
 * Round F live smoke: Grill confirm → auto-build Crew + Quote preview.
 * API-only against reused :8787. Does NOT Start / Reserve / spend Credits.
 */
import { test, expect } from '@playwright/test';
import {
  API_V1,
  getWallet,
  isLiveSmokeEnabled,
  loginViaTestSession,
} from './helpers';

const CONSUMER_EMAIL = process.env.PLAYWRIGHT_LIVE_EMAIL?.trim() || 'bernardtai@gmail.com';

test.describe('Round F — auto-build + quote (live, no Start)', () => {
  test.skip(!isLiveSmokeEnabled(), 'Set PLAYWRIGHT_LIVE=1');

  test('confirm auto-builds crew_plan with quote; wallet unchanged', async ({
    browser,
    request,
  }) => {
    test.setTimeout(240_000);

    const health = await request.get(`${API_V1}/health`);
    expect(health.ok()).toBeTruthy();

    const context = await browser.newContext();
    const auth = await loginViaTestSession(context.request, context, {
      email: CONSUMER_EMAIL,
    });
    const cookieHeader = auth.cookieHeader;
    const walletBefore = await getWallet(request, cookieHeader);

    const create = await request.post(`${API_V1}/chats`, {
      headers: { Cookie: cookieHeader, 'Content-Type': 'application/json' },
      data: {
        message: '做一份純文字 PDF，主題是週末社區咖啡活動，約一頁。',
        client_message_id: `live-round-f-${Date.now()}`,
      },
    });
    expect(create.ok(), await create.text()).toBeTruthy();
    const created = (await create.json()) as { data: { id: string } };
    const sessionId = created.data.id;

    let crewPlan: {
      kind: string;
      crew_id?: string;
      estimated_credits?: number;
      build_crew_cta?: boolean;
      steps?: unknown[];
    } | null = null;
    let lastQuoteId: string | undefined;
    let crewRef: string | null | undefined;

    for (let i = 0; i < 10; i += 1) {
      const detail = await request.get(`${API_V1}/chats/${sessionId}`, {
        headers: { Cookie: cookieHeader },
      });
      expect(detail.ok()).toBeTruthy();
      const body = (await detail.json()) as {
        data: {
          crew_ref?: string | null;
          run_context?: { last_quote_id?: string } | null;
          messages: Array<{
            role: string;
            planner_result?: {
              kind: string;
              options?: Array<{ id: string; label: string }>;
              crew_id?: string;
              estimated_credits?: number;
              build_crew_cta?: boolean;
              steps?: unknown[];
            } | null;
          }>;
        };
      };
      crewRef = body.data.crew_ref;
      lastQuoteId = body.data.run_context?.last_quote_id ?? lastQuoteId;
      const lastAi = [...body.data.messages].reverse().find((m) => m.role === 'assistant');
      const pr = lastAi?.planner_result;
      if (pr?.kind === 'crew_plan') {
        crewPlan = pr;
        break;
      }
      if (pr?.kind === 'need_clarification' && pr.options?.length) {
        const preferred =
          pr.options.find((o) => o.id === 'confirm') ??
          pr.options.find((o) => o.id === 'text-only') ??
          pr.options[0]!;
        const post = await request.post(`${API_V1}/chats/${sessionId}/messages`, {
          headers: { Cookie: cookieHeader, 'Content-Type': 'application/json' },
          data: {
            content: preferred.label,
            choice_id: preferred.id,
            choice_label: preferred.label,
            client_message_id: `live-round-f-choice-${i}-${Date.now()}`,
          },
        });
        expect(post.ok(), await post.text()).toBeTruthy();
        const turn = (await post.json()) as {
          data: {
            planner_result: NonNullable<typeof pr>;
            session: {
              crew_ref?: string | null;
              run_context?: { last_quote_id?: string } | null;
            };
          };
        };
        crewRef = turn.data.session.crew_ref ?? crewRef;
        lastQuoteId = turn.data.session.run_context?.last_quote_id ?? lastQuoteId;
        if (turn.data.planner_result.kind === 'crew_plan') {
          crewPlan = turn.data.planner_result;
          break;
        }
        continue;
      }
      break;
    }

    expect(crewPlan?.kind, 'expected auto-build crew_plan after grill confirm').toBe(
      'crew_plan',
    );
    expect(crewPlan?.build_crew_cta).not.toBe(true);
    expect(crewPlan?.crew_id || crewRef).toBeTruthy();
    expect(
      typeof crewPlan?.estimated_credits === 'number' || Boolean(lastQuoteId),
    ).toBeTruthy();

    const walletAfter = await getWallet(request, cookieHeader);
    expect(walletAfter.balance_credits).toBe(walletBefore.balance_credits);
    expect(walletAfter.reserved_credits).toBe(walletBefore.reserved_credits);

    await context.close();
  });
});
