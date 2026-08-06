-- Task execution, sync, and ledger extensions for MVP tickets 04-12

ALTER TABLE task_steps ADD COLUMN provider_usage_json TEXT;

ALTER TABLE quotes ADD COLUMN estimated_credits INTEGER;
ALTER TABLE quotes ADD COLUMN route_snapshot_json TEXT;
ALTER TABLE quotes ADD COLUMN line_items_json TEXT;

CREATE TABLE task_reservations (
  task_id TEXT PRIMARY KEY REFERENCES tasks(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reserved_credits INTEGER NOT NULL,
  captured_credits INTEGER,
  status TEXT NOT NULL CHECK (status IN ('reserved', 'captured', 'released')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_task_reservations_user_id ON task_reservations(user_id);

CREATE TABLE sync_mutations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_mutation_id TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('applied', 'duplicate', 'rejected')),
  change_json TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (user_id, client_mutation_id)
);

CREATE TABLE sync_changelog (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cursor_seq INTEGER NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  operation TEXT NOT NULL CHECK (operation IN ('upsert', 'delete')),
  revision INTEGER NOT NULL,
  payload_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (user_id, cursor_seq)
);

CREATE INDEX idx_sync_changelog_user_id ON sync_changelog(user_id);

CREATE TABLE stripe_webhook_events (
  id TEXT PRIMARY KEY,
  stripe_event_id TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  processed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
