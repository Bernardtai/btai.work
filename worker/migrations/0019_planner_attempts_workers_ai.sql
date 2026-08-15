-- Allow workers-ai as planner_attempts.provider (Cloudflare-first Assistant planner).
-- SQLite cannot ALTER CHECK constraints in-place; rebuild table.

CREATE TABLE planner_attempts_new (
  id TEXT PRIMARY KEY,
  call_group_id TEXT NOT NULL,
  session_id TEXT REFERENCES chat_sessions(id) ON DELETE CASCADE,
  owner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  operation TEXT NOT NULL CHECK (operation IN ('turn', 'draft', 'health_probe')),
  attempt_no INTEGER NOT NULL CHECK (attempt_no IN (1, 2)),
  provider TEXT NOT NULL CHECK (provider IN ('openrouter', 'runware', 'workers-ai')),
  logical_model_id TEXT NOT NULL,
  provider_model_id TEXT NOT NULL,
  outcome TEXT NOT NULL,
  http_status INTEGER,
  provider_error_code TEXT,
  input_tokens INTEGER,
  output_tokens INTEGER,
  provider_cost_usd_micro INTEGER,
  latency_ms INTEGER NOT NULL,
  provider_request_id TEXT,
  error_message TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (call_group_id, attempt_no)
);

INSERT INTO planner_attempts_new (
  id, call_group_id, session_id, owner_user_id, operation, attempt_no,
  provider, logical_model_id, provider_model_id, outcome, http_status,
  provider_error_code, input_tokens, output_tokens, provider_cost_usd_micro,
  latency_ms, provider_request_id, error_message, created_at
)
SELECT
  id, call_group_id, session_id, owner_user_id, operation, attempt_no,
  provider, logical_model_id, provider_model_id, outcome, http_status,
  provider_error_code, input_tokens, output_tokens, provider_cost_usd_micro,
  latency_ms, provider_request_id, error_message, created_at
FROM planner_attempts;

DROP TABLE planner_attempts;
ALTER TABLE planner_attempts_new RENAME TO planner_attempts;

CREATE INDEX idx_planner_attempts_session_created
  ON planner_attempts(session_id, created_at DESC);

CREATE INDEX idx_planner_attempts_outcome_created
  ON planner_attempts(outcome, created_at DESC);
