import type { Env } from '../../env';
import { verifyStripeSignature } from '../stripe';
import {
  claimStripeWebhookEvent,
  markStripeWebhookFailed,
  markStripeWebhookProcessed,
} from './inbox';
import { dispatchStripeEvent } from './handlers';

export type StripeWebhookResult =
  | { ok: true; duplicate?: boolean }
  | {
      ok: false;
      status: 400 | 409 | 503;
      code: string;
      message: string;
    };

/** Unsigned fixtures only in local unit/dev seams — never staging/production. */
export function allowsUnsignedStripeWebhooks(
  env: Pick<Env, 'ENVIRONMENT'>,
): boolean {
  const value = env.ENVIRONMENT?.trim().toLowerCase();
  return value === 'test' || value === 'development';
}

/**
 * Verify signature, claim inbox row with lease/owner token, dispatch, mark processed/failed.
 * Only the claim owner may mark terminal status. In-flight leases return retryable 503.
 */
export async function processStripeWebhook(
  env: Env,
  rawBody: string,
  signatureHeader: string | undefined,
): Promise<StripeWebhookResult> {
  const secret = env.STRIPE_WEBHOOK_SECRET?.trim();
  const unsignedOk = allowsUnsignedStripeWebhooks(env);

  if (!unsignedOk) {
    if (!secret) {
      return {
        ok: false,
        status: 503,
        code: 'STRIPE_WEBHOOK_NOT_CONFIGURED',
        message: 'Stripe webhook secret missing.',
      };
    }
    if (!signatureHeader || !verifyStripeSignature(rawBody, signatureHeader, secret)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_SIGNATURE',
        message: 'Stripe signature verification failed.',
      };
    }
  } else if (secret) {
    if (!signatureHeader || !verifyStripeSignature(rawBody, signatureHeader, secret)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_SIGNATURE',
        message: 'Stripe signature verification failed.',
      };
    }
  }

  let event: {
    id: string;
    type: string;
    livemode?: boolean;
    data: { object: Record<string, unknown> };
  };
  try {
    event = JSON.parse(rawBody) as typeof event;
  } catch {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_PAYLOAD',
      message: 'Webhook body must be JSON.',
    };
  }

  if (!event?.id || !event?.type) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_PAYLOAD',
      message: 'Missing event id or type.',
    };
  }

  const claim = await claimStripeWebhookEvent(env.DB, {
    stripeEventId: event.id,
    eventType: event.type,
    payloadJson: rawBody,
  });

  if (claim.outcome === 'duplicate') {
    return { ok: true, duplicate: true };
  }
  if (claim.outcome === 'in_flight') {
    return {
      ok: false,
      status: 503,
      code: 'WEBHOOK_IN_FLIGHT',
      message: 'Webhook event claim lease is held by another worker.',
    };
  }

  try {
    await dispatchStripeEvent(env.DB, env, event);
    const marked = await markStripeWebhookProcessed(
      env.DB,
      claim.inboxId,
      claim.claimOwnerToken,
    );
    if (!marked) {
      return {
        ok: false,
        status: 503,
        code: 'WEBHOOK_CLAIM_LOST',
        message: 'Webhook claim ownership lost before mark processed.',
      };
    }
    return { ok: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'WEBHOOK_HANDLER_FAILED';
    await markStripeWebhookFailed(
      env.DB,
      claim.inboxId,
      claim.claimOwnerToken,
      message,
    );
    return {
      ok: false,
      status: 503,
      code: 'WEBHOOK_HANDLER_FAILED',
      message,
    };
  }
}
