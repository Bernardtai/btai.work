-- Additive stage support for durable generation (pilot: photo-restyle `restyle`).
-- Rebuilds provider_jobs uniqueness: (task_id, attempt_id, stage_key) instead of
-- (task_id, attempt_id, provider). Does not drop historical 0013 file.

CREATE TABLE provider_jobs_0014 (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  attempt_id TEXT NOT NULL,
  stage_key TEXT NOT NULL DEFAULT 'default',
  stage_index INTEGER NOT NULL DEFAULT 0,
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
  UNIQUE (task_id, attempt_id, stage_key),
  UNIQUE (idempotency_key)
);

INSERT INTO provider_jobs_0014 (
  id, task_id, attempt_id, stage_key, stage_index, workflow_instance_id, provider,
  provider_job_id, modality, state, last_provider_state, last_progress_fingerprint,
  last_progress_at, next_check_at, poll_count, lease_owner, lease_token, lease_expires_at,
  idempotency_key, submitted_at, completed_at, last_error_class, reconciliation_status,
  safety_horizon_at, artifact_url_hash, created_at, updated_at
)
SELECT
  id, task_id, attempt_id, 'default', 0, workflow_instance_id, provider,
  provider_job_id, modality, state, last_provider_state, last_progress_fingerprint,
  last_progress_at, next_check_at, poll_count, lease_owner, lease_token, lease_expires_at,
  idempotency_key, submitted_at, completed_at, last_error_class, reconciliation_status,
  safety_horizon_at, artifact_url_hash, created_at, updated_at
FROM provider_jobs;

DROP TABLE provider_jobs;
ALTER TABLE provider_jobs_0014 RENAME TO provider_jobs;

CREATE INDEX idx_provider_jobs_task_id ON provider_jobs(task_id);
CREATE INDEX idx_provider_jobs_state ON provider_jobs(state);
CREATE INDEX idx_provider_jobs_next_check ON provider_jobs(next_check_at);
CREATE INDEX idx_provider_jobs_lease_expires ON provider_jobs(lease_expires_at);
CREATE INDEX idx_provider_jobs_reconciliation ON provider_jobs(reconciliation_status);
CREATE INDEX idx_provider_jobs_provider_job
  ON provider_jobs(provider, provider_job_id);
CREATE INDEX idx_provider_jobs_stage ON provider_jobs(task_id, stage_key);
