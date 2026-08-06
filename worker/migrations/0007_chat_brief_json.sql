-- Assistant P0: persist Grill session brief (4 fields + confirmed).
-- Draft / deterministic crew build reads ONLY brief_json; never draft until confirmed=true.
--
-- Apply locally after pull:
--   npm run db:migrate:local
-- Remote:
--   npm run db:migrate:remote

ALTER TABLE chat_sessions ADD COLUMN brief_json TEXT;
