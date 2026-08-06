-- Additive: durable provider job progress / lease SSOT for long-running media.
-- Does not alter existing task/reservation rows. No secrets / prompts / PII.

CREATE TABLE provider_jobs (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  attempt_id TEXT NOT NULL,
  workflow_instance_id TEXT,
  provider TEXT NOT NULL,
  provider_job_id TEXT,
  modality TEXT NOT NULL CHECK (modality IN ('image', 'video', 'other')),
  state TEXT NOT NULL DEFAULT 'queued',
  last_provider_state TEXT,
  last_progress_fingerprint TEXT,
  last_progress_at TEXT,
  next_check_at TEXT,
  poll_count INTEGER NOT NULL DEFAULT 0,
  lease_owner TEXT,
  lease_token TEXT,
  lease_expires_at TEXT,
  idempotency_key TEXT NOT NULL,
  submitted_at TEXT,
  completed_at TEXT,
  last_error_class TEXT,
  reconciliation_status TEXT NOT NULL DEFAULT 'none'
    CHECK (reconciliation_status IN (
      'none',
      'needed',
      'in_progress',
      'resolved',
      'manual_review'
    )),
  safety_horizon_at TEXT,
  artifact_url_hash TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (task_id, attempt_id, provider),
  UNIQUE (idempotency_key)
);

CREATE INDEX idx_provider_jobs_task_id ON provider_jobs(task_id);
CREATE INDEX idx_provider_jobs_state ON provider_jobs(state);
CREATE INDEX idx_provider_jobs_next_check ON provider_jobs(next_check_at);
CREATE INDEX idx_provider_jobs_lease_expires ON provider_jobs(lease_expires_at);
CREATE INDEX idx_provider_jobs_reconciliation ON provider_jobs(reconciliation_status);
CREATE INDEX idx_provider_jobs_provider_job
  ON provider_jobs(provider, provider_job_id);

-- Idempotent webhook / poll race receipts (delivery id only; no payload body).
CREATE TABLE provider_webhook_receipts (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  delivery_id TEXT NOT NULL,
  provider_job_id TEXT,
  task_id TEXT,
  received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (provider, delivery_id)
);

CREATE INDEX idx_provider_webhook_receipts_job
  ON provider_webhook_receipts(provider, provider_job_id);
