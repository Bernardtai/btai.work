-- Phase 5 A3: user-owned Assistant chat sessions + messages (C-hybrid server truth)
-- Assistant turns are platform-billed — never touch wallets / ledger_entries.
--
-- Apply locally after pull:
--   npm run db:migrate:local
-- Remote:
--   npm run db:migrate:remote
-- Without this migration, GET/POST /v1/chats fail (missing chat_sessions / chat_messages).

CREATE TABLE chat_sessions (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  pinned INTEGER NOT NULL DEFAULT 0,
  crew_ref TEXT,
  last_message_at TEXT,
  message_seq INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_chat_sessions_owner_updated
  ON chat_sessions(owner_user_id, updated_at DESC);

CREATE INDEX idx_chat_sessions_owner_pinned
  ON chat_sessions(owner_user_id, pinned DESC, updated_at DESC);

CREATE TABLE chat_messages (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
  owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content TEXT NOT NULL,
  client_message_id TEXT,
  planner_result_json TEXT,
  seq INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (session_id, seq),
  UNIQUE (session_id, client_message_id)
);

CREATE INDEX idx_chat_messages_session_seq
  ON chat_messages(session_id, seq);

CREATE INDEX idx_chat_messages_owner_session
  ON chat_messages(owner_user_id, session_id);
