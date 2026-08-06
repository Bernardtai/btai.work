-- Favorite My Crew (owner-scoped). Additive; existing rows default not favorite.
ALTER TABLE crews ADD COLUMN is_favorite INTEGER NOT NULL DEFAULT 0;
ALTER TABLE crews ADD COLUMN favorited_at TEXT NULL;

CREATE INDEX IF NOT EXISTS idx_crews_owner_favorite
  ON crews(owner_user_id, is_favorite, favorited_at);
