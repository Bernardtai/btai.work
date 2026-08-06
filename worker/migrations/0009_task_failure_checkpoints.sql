CREATE TABLE IF NOT EXISTS task_step_checkpoints (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  step_order INTEGER NOT NULL,
  worker_ref TEXT NOT NULL,
  artifact_id TEXT NOT NULL,
  mime TEXT NOT NULL,
  content_hash TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (task_id, step_order)
);

-- failure_json on task_steps (additive; SQLite ALTER)
ALTER TABLE task_steps ADD COLUMN failure_json TEXT;
