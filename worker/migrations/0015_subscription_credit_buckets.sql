-- Subscription + expiring bucket ledger foundation (ADR-0014).
-- Wallets remain a projection; credit_buckets are authoritative when enabled.

CREATE TABLE stripe_customers (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  stripe_customer_id TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  stripe_subscription_id TEXT NOT NULL UNIQUE,
  plan_key TEXT NOT NULL CHECK (plan_key IN ('starter', 'pro', 'expert')),
  pending_plan_key TEXT CHECK (
    pending_plan_key IS NULL OR pending_plan_key IN ('starter', 'pro', 'expert')
  ),
  status TEXT NOT NULL CHECK (
    status IN ('incomplete', 'trialing', 'active', 'past_due', 'paused', 'canceled', 'unpaid')
  ),
  current_period_start TEXT NOT NULL,
  current_period_end TEXT NOT NULL,
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0 CHECK (cancel_at_period_end IN (0, 1)),
  canceled_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (current_period_end > current_period_start)
);

CREATE INDEX idx_subscriptions_user_id ON subscriptions(user_id);
CREATE INDEX idx_subscriptions_status_period_end
  ON subscriptions(status, current_period_end);

CREATE TABLE credit_buckets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source_kind TEXT NOT NULL CHECK (
    source_kind IN ('subscription', 'topup', 'trial', 'adjustment', 'legacy_mixed')
  ),
  grant_key TEXT NOT NULL UNIQUE,
  source_reference_type TEXT,
  source_reference_id TEXT,
  granted_credits INTEGER NOT NULL CHECK (granted_credits >= 0),
  available_credits INTEGER NOT NULL CHECK (available_credits >= 0),
  reserved_credits INTEGER NOT NULL DEFAULT 0 CHECK (reserved_credits >= 0),
  captured_credits INTEGER NOT NULL DEFAULT 0 CHECK (captured_credits >= 0),
  expired_credits INTEGER NOT NULL DEFAULT 0 CHECK (expired_credits >= 0),
  expires_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (
    granted_credits =
      available_credits + reserved_credits + captured_credits + expired_credits
  ),
  CHECK (
    (source_kind = 'subscription' AND expires_at IS NOT NULL)
    OR (source_kind IN ('topup', 'legacy_mixed') AND expires_at IS NULL)
    OR source_kind IN ('trial', 'adjustment')
  )
);

CREATE INDEX idx_credit_buckets_user_fefo
  ON credit_buckets(user_id, expires_at, created_at, id);
CREATE INDEX idx_credit_buckets_expiry
  ON credit_buckets(expires_at)
  WHERE expires_at IS NOT NULL AND available_credits > 0;

CREATE TABLE credit_reservations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reference_type TEXT NOT NULL,
  reference_id TEXT NOT NULL,
  amount_credits INTEGER NOT NULL CHECK (amount_credits >= 0),
  captured_credits INTEGER NOT NULL DEFAULT 0 CHECK (captured_credits >= 0),
  released_credits INTEGER NOT NULL DEFAULT 0 CHECK (released_credits >= 0),
  status TEXT NOT NULL DEFAULT 'reserved' CHECK (
    status IN ('reserved', 'captured', 'released')
  ),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (user_id, reference_type, reference_id),
  CHECK (captured_credits + released_credits <= amount_credits),
  CHECK (
    (status = 'reserved' AND captured_credits = 0 AND released_credits = 0)
    OR (
      status = 'captured'
      AND captured_credits + released_credits = amount_credits
    )
    OR (
      status = 'released'
      AND captured_credits = 0
      AND released_credits = amount_credits
    )
  )
);

CREATE INDEX idx_credit_reservations_user_status
  ON credit_reservations(user_id, status);

CREATE TABLE credit_reservation_allocations (
  id TEXT PRIMARY KEY,
  reservation_id TEXT NOT NULL REFERENCES credit_reservations(id) ON DELETE CASCADE,
  bucket_id TEXT NOT NULL REFERENCES credit_buckets(id) ON DELETE RESTRICT,
  allocated_credits INTEGER NOT NULL CHECK (allocated_credits >= 0),
  captured_credits INTEGER NOT NULL DEFAULT 0 CHECK (captured_credits >= 0),
  released_available_credits INTEGER NOT NULL DEFAULT 0
    CHECK (released_available_credits >= 0),
  released_expired_credits INTEGER NOT NULL DEFAULT 0
    CHECK (released_expired_credits >= 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (reservation_id, bucket_id),
  CHECK (
    captured_credits + released_available_credits + released_expired_credits
      <= allocated_credits
  )
);

CREATE INDEX idx_credit_reservation_allocations_bucket
  ON credit_reservation_allocations(bucket_id);

CREATE TABLE subscription_invoice_grants (
  id TEXT PRIMARY KEY,
  stripe_invoice_id TEXT NOT NULL UNIQUE,
  subscription_id TEXT NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
  bucket_id TEXT NOT NULL UNIQUE REFERENCES credit_buckets(id) ON DELETE RESTRICT,
  billing_period_start TEXT NOT NULL,
  billing_period_end TEXT NOT NULL,
  credits_granted INTEGER NOT NULL CHECK (credits_granted >= 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (billing_period_end > billing_period_start)
);

CREATE INDEX idx_subscription_invoice_grants_subscription
  ON subscription_invoice_grants(subscription_id, billing_period_end);

-- A persistent guard row lets one D1 batch fail atomically when its optimistic
-- preconditions are stale. CHECK failure rolls the entire batch back.
CREATE TABLE credit_ledger_operations (
  operation_key TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  operation_kind TEXT NOT NULL CHECK (
    operation_kind IN ('legacy_backfill', 'grant', 'reserve', 'capture', 'release', 'expire', 'reconcile')
  ),
  guard_value INTEGER NOT NULL CHECK (guard_value = 1),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_credit_ledger_operations_user
  ON credit_ledger_operations(user_id, created_at);
