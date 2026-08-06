-- Webhook claim lease + owner token (retry-safe reclaim).
-- Additive only; does not alter 0015/0016 semantics.

ALTER TABLE stripe_webhook_events ADD COLUMN claim_owner_token TEXT;
ALTER TABLE stripe_webhook_events ADD COLUMN claim_expires_at TEXT;

CREATE INDEX IF NOT EXISTS idx_stripe_webhook_events_claim_lease
  ON stripe_webhook_events(status, claim_expires_at);

-- Durable top-up fulfillment guard (idempotent even when bucket flag/path is off).
CREATE TABLE IF NOT EXISTS payment_fulfillments (
  payment_id TEXT PRIMARY KEY REFERENCES payments(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  credits_granted INTEGER NOT NULL CHECK (credits_granted >= 0),
  grant_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_payment_fulfillments_user
  ON payment_fulfillments(user_id, created_at);
