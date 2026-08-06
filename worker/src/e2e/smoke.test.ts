import { beforeEach, describe, expect, it } from 'vitest';
import app from '../app';
import { getInlineTaskQueue, resetInlineTaskQueue } from '../queue/inline';
import { processTaskQueueMessage } from '../queue/consumer';
import { resetProviderRegistry } from '../providers/registry';
import { computeSnowQuote } from '../pricing/service';
import { createQuote } from '../quotes/service';
import { getTask } from '../tasks/service';
import { createTestDatabase, createTestEnv, seedAuthSession } from '../test/sqlite-db';

describe('mvp e2e smoke', () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>;
  let env: ReturnType<typeof createTestEnv>;
  let authCookie: string;

  beforeEach(async () => {
    resetProviderRegistry();
    resetInlineTaskQueue();
    db = await createTestDatabase(true);
    env = createTestEnv(db);
    getInlineTaskQueue().setHandler(async (message) => {
      await processTaskQueueMessage(message, env);
    });
    const auth = await seedAuthSession(db, env);
    authCookie = auth.cookie;
  });

  it('smoke: snow createQuote allowed after Markets publish', async () => {
    const quote = await createQuote(db, 'test-user-1', 'crew', 'official.snow-scene-short', {});
    expect(quote.max_reserved_credits).toBe(computeSnowQuote().max_reserved_credits);
  });

  it('smoke: snow quote is R-card ceiling and task succeeds', async () => {
    const quote = await createQuote(db, 'test-user-1', 'crew', 'official.snow-scene-short', {});
    expect(quote.max_reserved_credits).toBe(computeSnowQuote().max_reserved_credits);
    expect(quote.max_reserved_credits).not.toBe(210_000);

    const response = await app.request(
      '/v1/tasks',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: authCookie,
          'Idempotency-Key': 'smoke-snow-1',
        },
        body: JSON.stringify({ quote_id: quote.id }),
      },
      env,
    );
    expect(response.status).toBe(201);
  });

  it('smoke: pdf preserve_mode path', async () => {
    const quote = await createQuote(db, 'test-user-1', 'crew', 'official.structured-pdf-studio', {
      text: '# Title\n\nBody',
      preserve_mode: true,
    });

    const response = await app.request(
      '/v1/tasks',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: authCookie,
          'Idempotency-Key': 'smoke-pdf-1',
        },
        body: JSON.stringify({
          quote_id: quote.id,
          input: { text: '# Title\n\nBody', preserve_mode: true },
        }),
      },
      env,
    );

    const body = (await response.json()) as { data: { status: string; id: string } };
    expect(response.status).toBe(201);
    expect(['queued', 'running']).toContain(body.data.status);
    await getInlineTaskQueue().drain();
    const settled = await getTask(db, 'test-user-1', body.data.id);
    expect(settled?.status).toBe('succeeded');
  });

  it('smoke: stripe checkout + webhook topup', async () => {
    const checkout = await app.request(
      '/v1/billing/checkout-sessions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: authCookie,
          'Idempotency-Key': 'smoke-checkout-1',
        },
        body: JSON.stringify({ product_key: 'topup_1m' }),
      },
      env,
    );
    expect(checkout.status).toBe(201);
    expect(checkout.status).toBe(201);
    const checkoutBody = (await checkout.json()) as { data: { payment_id: string } };

    const webhook = await app.request(
      '/v1/webhooks/stripe',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'evt_smoke_1',
          type: 'checkout.session.completed',
          data: {
            object: {
              id: checkoutBody.data.payment_id,
              metadata: { payment_id: checkoutBody.data.payment_id },
            },
          },
        }),
      },
      env,
    );
    const webhookBody = await webhook.text();
    expect(webhook.status, webhookBody).toBe(200);

    const wallet = await app.request('/v1/wallet', { headers: { Cookie: authCookie } }, env);
    const walletBody = (await wallet.json()) as { data: { available_credits: number } };
    expect(walletBody.data.available_credits).toBe(1_500_000);
  });
});
