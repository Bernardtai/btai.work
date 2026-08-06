# packages/sync

IndexedDB-backed client sync layer for btai.work MVP.

## Stores

| Store | Key | Purpose |
|-------|-----|---------|
| `bootstrap` | `snapshot` | Last bootstrap payload + `fetched_at` |
| `sync_meta` | `meta` | `{ cursor, server_revision, last_pull_at }` |
| `outbox` | `client_mutation_id` | Pending locale mutations |
| `preferences` | `current` | Local locale mirror |

MVP supports only `user.preferences.locale` mutations. No upload outbox.
