-- User feedback capture (P0-C): inline 👍/👎 + comment on chat/task/crew results.
-- Durable, per-user, scoped to drive the feedback→enhance→feedback loop.

CREATE TABLE IF NOT EXISTS user_feedback (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  scope TEXT NOT NULL,               -- 'task' | 'chat' | 'crew'
  scope_id TEXT NOT NULL,            -- task id / chat session id / crew id
  sentiment TEXT NOT NULL,           -- 'positive' | 'negative' | 'neutral'
  tags TEXT,                         -- JSON array of closed-set tags
  comment TEXT,
  source TEXT NOT NULL DEFAULT 'inline',  -- 'inline' | 'task_result'
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_user_feedback_user
  ON user_feedback(user_id, created_at);

CREATE INDEX IF NOT EXISTS idx_user_feedback_scope
  ON user_feedback(scope, scope_id);

CREATE INDEX IF NOT EXISTS idx_user_feedback_sentiment
  ON user_feedback(sentiment, created_at);
