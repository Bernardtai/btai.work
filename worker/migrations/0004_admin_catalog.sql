-- GAP-30: admin_users / admin_sessions + catalog draft→publish documents
-- AdminAuth is independent of consumer users (ADR-0009).
-- Catalog seed JSON bootstraps empty rows only; never silently overwrite published.

-- ---------------------------------------------------------------------------
-- Admin identity (≠ users / sessions)
-- ---------------------------------------------------------------------------

CREATE TABLE admin_users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'disabled')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE admin_sessions (
  id TEXT PRIMARY KEY,
  admin_user_id TEXT NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  last_seen_at TEXT
);

CREATE INDEX idx_admin_sessions_admin_user_id ON admin_sessions(admin_user_id);
CREATE INDEX idx_admin_sessions_expires_at ON admin_sessions(expires_at);

-- ---------------------------------------------------------------------------
-- Catalog documents (full JSON payload; draft vs published lanes)
-- ---------------------------------------------------------------------------

CREATE TABLE catalog_documents (
  lane TEXT PRIMARY KEY CHECK (lane IN ('draft', 'published')),
  catalog_version TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_by_admin_id TEXT REFERENCES admin_users(id) ON DELETE SET NULL
);

CREATE TABLE catalog_publish_events (
  id TEXT PRIMARY KEY,
  catalog_version TEXT NOT NULL,
  published_by_admin_id TEXT NOT NULL REFERENCES admin_users(id),
  published_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  note TEXT
);

CREATE INDEX idx_catalog_publish_events_published_at ON catalog_publish_events(published_at);
