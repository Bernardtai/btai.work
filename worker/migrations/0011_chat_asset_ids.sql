-- Phase: first-class chat asset_ids (additive; nullable for dual-read).
-- Session + message typed attachment refs — production writes must not rely on `asset:` string scrape.
--
-- Apply:
--   npm run db:migrate:local
-- Remote:
--   npm run db:migrate:remote

ALTER TABLE chat_sessions ADD COLUMN asset_ids_json TEXT;
ALTER TABLE chat_messages ADD COLUMN asset_ids_json TEXT;
