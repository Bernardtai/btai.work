import type { Locale } from '../auth/types';

export interface SyncCursorPayload {
  server_revision: number;
  sequence: number;
}

export function encodeSyncCursor(payload: SyncCursorPayload): string {
  return btoa(JSON.stringify(payload))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

export function decodeSyncCursor(cursor: string): SyncCursorPayload | null {
  try {
    const normalized = cursor.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
    const parsed = JSON.parse(atob(padded)) as SyncCursorPayload;
    if (
      typeof parsed.server_revision !== 'number' ||
      typeof parsed.sequence !== 'number'
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function buildSyncCursor(revision: number, sequence = 0): string {
  return encodeSyncCursor({ server_revision: revision, sequence });
}

export interface SyncChange {
  cursor: string;
  entity_type: 'user.preferences.locale';
  entity_id: string;
  operation: 'upsert' | 'delete';
  revision: number;
  payload: { locale: Locale };
  updated_at: string;
}
