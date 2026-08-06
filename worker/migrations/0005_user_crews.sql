-- GAP-27 / Phase 5 A1: user My Crew fields (visibility + opaque step refs)
-- Official catalog crews keep using crew_versions / crew_steps; user drafts store steps_json.

ALTER TABLE crews ADD COLUMN visibility TEXT NOT NULL DEFAULT 'private';
ALTER TABLE crews ADD COLUMN description TEXT NOT NULL DEFAULT '';
ALTER TABLE crews ADD COLUMN icon TEXT NOT NULL DEFAULT '🎬';
ALTER TABLE crews ADD COLUMN steps_json TEXT NOT NULL DEFAULT '[]';

CREATE INDEX IF NOT EXISTS idx_crews_owner_visibility ON crews(owner_user_id, visibility);
