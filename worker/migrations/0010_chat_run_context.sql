-- Additive chat_sessions columns for same-session continuation.
ALTER TABLE chat_sessions ADD COLUMN run_context_json TEXT;
ALTER TABLE chat_sessions ADD COLUMN rolling_summary TEXT;
