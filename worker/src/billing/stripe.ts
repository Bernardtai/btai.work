import { createHmac, timingSafeEqual } from 'node:crypto';

/** Pinned Stripe API version for all form-urlencoded fetch calls. */
export const STRIPE_API_VERSION = '2025-04-30.basil';

export type StripeCheckoutSession = {
  id: string;
  url: string;
};

export type StripePortalSession = {
  id: string;
  url: string;
};

export type StripeCustomer = {
  id: string;
};

export type StripeSubscription = {
  id: string;
  customer: string;
  status: string;
  livemode: boolean;
  current_period_start: number;
  current_period_end: number;
  cancel_at_period_end: boolean;
  canceled_at: number | null;
  items: {
    data: Array<{
      price?: { id?: string } | null;
      quantity?: number | null;
    }>;
  };
  metadata?: Record<string, string>;
};

export type StripeInvoice = {
  id: string;
  customer: string | { id?: string } | null;
  subscription: string | { id?: string } | null;
  currency: string;
  status: string;
  livemode: boolean;
  amount_paid?: number;
  period_start?: number;
  period_end?: number;
  lines?: {
    data?: Array<{
      id?: string;
      type?: string | null;
      price?: { id?: string } | null;
      quantity?: number | null;
      period?: { start?: number; end?: number };
    }>;
  };
};

export class StripeApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body: unknown,
  ) {
    super(message);
    this.name = 'StripeApiError';
  }
}

export function stripeCheckoutConfigured(env: {
  STRIPE_API_KEY?: string;
  STRIPE_ONETIME_1M?: string;
}): boolean {
  return Boolean(env.STRIPE_API_KEY?.trim() && env.STRIPE_ONETIME_1M?.trim());
}

export function stripeSubscriptionPricesConfigured(env: {
  STRIPE_API_KEY?: string;
  STRIPE_MONTHLY_STARTER?: string;
  STRIPE_MONTHLY_PRO?: string;
  STRIPE_MONTHLY_EXPERT?: string;
}): boolean {
  return Boolean(
    env.STRIPE_API_KEY?.trim() &&
      env.STRIPE_MONTHLY_STARTER?.trim() &&
      env.STRIPE_MONTHLY_PRO?.trim() &&
      env.STRIPE_MONTHLY_EXPERT?.trim(),
  );
}

function stripeHeaders(apiKey: string, idempotencyKey?: string): HeadersInit {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/x-www-form-urlencoded',
    'Stripe-Version': STRIPE_API_VERSION,
  };
  if (idempotencyKey?.trim()) {
    headers['Idempotency-Key'] = idempotencyKey.trim();
  }
  return headers;
}

async function stripeFormRequest<T extends Record<string, unknown>>(opts: {
  apiKey: string;
  path: string;
  method?: 'GET' | 'POST';
  body?: URLSearchParams;
  idempotencyKey?: string;
  fetchImpl?: typeof fetch;
}): Promise<T> {
  const fetchFn = opts.fetchImpl ?? fetch;
  const response = await fetchFn(`https://api.stripe.com${opts.path}`, {
    method: opts.method ?? (opts.body ? 'POST' : 'GET'),
    headers: stripeHeaders(opts.apiKey, opts.idempotencyKey),
    body: opts.body?.toString(),
  });

  const json = (await response.json()) as T & { error?: { message?: string; type?: string } };
  if (!response.ok) {
    throw new StripeApiError(
      json.error?.message ?? `Stripe request failed (${opts.path}).`,
      response.status,
      json,
    );
  }
  return json;
}

export async function createStripeCheckoutSession(opts: {
  apiKey: string;
  priceId: string;
  successUrl: string;
  cancelUrl: string;
  /** Defaults to `payment` for top-up backward compatibility. */
  mode?: 'payment' | 'subscription';
  paymentId?: string;
  customerId?: string;
  clientReferenceId?: string;
  metadata?: Record<string, string>;
  subscriptionMetadata?: Record<string, string>;
  idempotencyKey?: string;
  fetchImpl?: typeof fetch;
}): Promise<StripeCheckoutSession> {
  const mode = opts.mode ?? 'payment';
  const body = new URLSearchParams();
  body.set('mode', mode);
  body.set('line_items[0][price]', opts.priceId);
  body.set('line_items[0][quantity]', '1');
  body.set('success_url', opts.successUrl);
  body.set('cancel_url', opts.cancelUrl);

  if (opts.customerId) {
    body.set('customer', opts.customerId);
  } else if (mode === 'subscription') {
    body.set('customer_creation', 'always');
  }

  if (opts.paymentId) {
    body.set('metadata[payment_id]', opts.paymentId);
    body.set('client_reference_id', opts.paymentId);
  }
  if (opts.clientReferenceId) {
    body.set('client_reference_id', opts.clientReferenceId);
  }
  if (opts.metadata) {
    for (const [key, value] of Object.entries(opts.metadata)) {
      body.set(`metadata[${key}]`, value);
    }
  }
  if (opts.subscriptionMetadata) {
    for (const [key, value] of Object.entries(opts.subscriptionMetadata)) {
      body.set(`subscription_data[metadata][${key}]`, value);
    }
  }

  const json = await stripeFormRequest<{
    id?: string;
    url?: string | null;
  }>({
    apiKey: opts.apiKey,
    path: '/v1/checkout/sessions',
    body,
    idempotencyKey: opts.idempotencyKey,
    fetchImpl: opts.fetchImpl,
  });

  if (!json.id || !json.url) {
    throw new StripeApiError('Stripe Checkout Session create failed.', 502, json);
  }

  return { id: json.id, url: json.url };
}

export async function createStripeCustomer(opts: {
  apiKey: string;
  email?: string | null;
  userId: string;
  idempotencyKey?: string;
  fetchImpl?: typeof fetch;
}): Promise<StripeCustomer> {
  const body = new URLSearchParams();
  body.set('metadata[user_id]', opts.userId);
  if (opts.email) body.set('email', opts.email);

  const json = await stripeFormRequest<{ id?: string }>({
    apiKey: opts.apiKey,
    path: '/v1/customers',
    body,
    idempotencyKey: opts.idempotencyKey ?? `customer:${opts.userId}`,
    fetchImpl: opts.fetchImpl,
  });
  if (!json.id) {
    throw new StripeApiError('Stripe Customer create failed.', 502, json);
  }
  return { id: json.id };
}

export async function retrieveStripeCustomer(opts: {
  apiKey: string;
  customerId: string;
  fetchImpl?: typeof fetch;
}): Promise<StripeCustomer> {
  const json = await stripeFormRequest<{ id?: string }>({
    apiKey: opts.apiKey,
    path: `/v1/customers/${encodeURIComponent(opts.customerId)}`,
    method: 'GET',
    fetchImpl: opts.fetchImpl,
  });
  if (!json.id) {
    throw new StripeApiError('Stripe Customer retrieve failed.', 502, json);
  }
  return { id: json.id };
}

export async function createStripePortalSession(opts: {
  apiKey: string;
  customerId: string;
  returnUrl: string;
  idempotencyKey?: string;
  fetchImpl?: typeof fetch;
}): Promise<StripePortalSession> {
  const body = new URLSearchParams();
  body.set('customer', opts.customerId);
  body.set('return_url', opts.returnUrl);

  const json = await stripeFormRequest<{ id?: string; url?: string | null }>({
    apiKey: opts.apiKey,
    path: '/v1/billing_portal/sessions',
    body,
    idempotencyKey: opts.idempotencyKey,
    fetchImpl: opts.fetchImpl,
  });
  if (!json.id || !json.url) {
    throw new StripeApiError('Stripe Portal Session create failed.', 502, json);
  }
  return { id: json.id, url: json.url };
}

export async function retrieveStripeSubscription(opts: {
  apiKey: string;
  subscriptionId: string;
  fetchImpl?: typeof fetch;
}): Promise<StripeSubscription> {
  const json = await stripeFormRequest<StripeSubscription>({
    apiKey: opts.apiKey,
    path: `/v1/subscriptions/${encodeURIComponent(opts.subscriptionId)}`,
    method: 'GET',
    fetchImpl: opts.fetchImpl,
  });
  if (!json.id) {
    throw new StripeApiError('Stripe Subscription retrieve failed.', 502, json);
  }
  return json;
}

export async function retrieveStripeInvoice(opts: {
  apiKey: string;
  invoiceId: string;
  fetchImpl?: typeof fetch;
}): Promise<StripeInvoice> {
  const json = await stripeFormRequest<StripeInvoice>({
    apiKey: opts.apiKey,
    path: `/v1/invoices/${encodeURIComponent(opts.invoiceId)}`,
    method: 'GET',
    fetchImpl: opts.fetchImpl,
  });
  if (!json.id) {
    throw new StripeApiError('Stripe Invoice retrieve failed.', 502, json);
  }
  return json;
}

/** Stripe-Signature header: `t=…,v1=…` (may include multiple v1). */
export function verifyStripeSignature(
  payload: string,
  signatureHeader: string,
  secret: string,
  toleranceSeconds = 300,
): boolean {
  const pairs = signatureHeader.split(',').map((part) => {
    const eq = part.indexOf('=');
    if (eq < 0) return ['', ''] as const;
    return [part.slice(0, eq), part.slice(eq + 1)] as const;
  });

  const timestamp = pairs.find(([k]) => k === 't')?.[1];
  const signatures = pairs.filter(([k]) => k === 'v1').map(([, v]) => v);
  if (!timestamp || signatures.length === 0) return false;

  const ts = Number(timestamp);
  if (!Number.isFinite(ts)) return false;
  const age = Math.abs(Math.floor(Date.now() / 1000) - ts);
  if (age > toleranceSeconds) return false;

  const signedPayload = `${timestamp}.${payload}`;
  const expected = createHmac('sha256', secret).update(signedPayload, 'utf8').digest('hex');
  const expectedBuf = Buffer.from(expected, 'utf8');

  return signatures.some((sig) => {
    try {
      const got = Buffer.from(sig, 'utf8');
      return got.length === expectedBuf.length && timingSafeEqual(got, expectedBuf);
    } catch {
      return false;
    }
  });
}

export function signStripePayload(
  payload: string,
  secret: string,
  timestamp = Math.floor(Date.now() / 1000),
) {
  const signedPayload = `${timestamp}.${payload}`;
  const v1 = createHmac('sha256', secret).update(signedPayload, 'utf8').digest('hex');
  return { timestamp, header: `t=${timestamp},v1=${v1}` };
}
