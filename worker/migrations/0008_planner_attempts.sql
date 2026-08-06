CREATE TABLE planner_attempts (
  id TEXT PRIMARY KEY,
  call_group_id TEXT NOT NULL,
  session_id TEXT REFERENCES chat_sessions(id) ON DELETE CASCADE,
  owner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  operation TEXT NOT NULL CHECK (operation IN ('turn', 'draft', 'health_probe')),
  attempt_no INTEGER NOT NULL CHECK (attempt_no IN (1, 2)),
  provider TEXT NOT NULL CHECK (provider IN ('openrouter', 'runware')),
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

CREATE INDEX idx_planner_attempts_session_created
  ON planner_attempts(session_id, created_at DESC);

CREATE INDEX idx_planner_attempts_outcome_created
  ON planner_attempts(outcome, created_at DESC);
