-- Webhook claim/process inbox state for Stripe events (retry-safe).

ALTER TABLE stripe_webhook_events ADD COLUMN status TEXT NOT NULL DEFAULT 'processed';
ALTER TABLE stripe_webhook_events ADD COLUMN last_error TEXT;
ALTER TABLE stripe_webhook_events ADD COLUMN attempt_count INTEGER NOT NULL DEFAULT 1;
ALTER TABLE stripe_webhook_events ADD COLUMN claimed_at TEXT;

CREATE INDEX IF NOT EXISTS idx_stripe_webhook_events_status
  ON stripe_webhook_events(status, claimed_at);
