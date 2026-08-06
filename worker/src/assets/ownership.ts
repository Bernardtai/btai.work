/**
 * Validate that asset_ids belong to the caller, are ready, and within caps.
 * Fail-closed against cross-user injection.
 */

import {
  ALLOWED_CHAT_MIMES,
  ALLOWED_TASK_MIMES,
  ALLOWED_EXECUTE_MIMES,
} from './mime-allowlist';

export const MAX_CHAT_ASSET_IDS = 8;

export { ALLOWED_CHAT_MIMES, ALLOWED_TASK_MIMES, ALLOWED_EXECUTE_MIMES };

export type OwnedAssetRef = {
  id: string;
  mime_type: string;
  byte_size: number | null;
  status: string;
};

export class AssetOwnershipError extends Error {
  constructor(
    public readonly code:
      | 'ASSET_NOT_FOUND'
      | 'ASSET_NOT_READY'
      | 'ASSET_MIME_NOT_ALLOWED'
      | 'ASSET_LIMIT_EXCEEDED'
      | 'ASSET_IDS_INVALID',
    message: string,
  ) {
    super(message);
    this.name = 'AssetOwnershipError';
  }
}

/** Normalize / dedupe raw asset id list (additive API input). */
export function normalizeAssetIds(raw: unknown, max = MAX_CHAT_ASSET_IDS): string[] {
  if (raw == null) return [];
  if (!Array.isArray(raw)) {
    throw new AssetOwnershipError('ASSET_IDS_INVALID', 'asset_ids must be an array of strings.');
  }
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') {
      throw new AssetOwnershipError('ASSET_IDS_INVALID', 'asset_ids entries must be strings.');
    }
    const id = item.trim();
    if (!id) continue;
    if (!/^[a-zA-Z0-9_-]{8,128}$/.test(id)) {
      throw new AssetOwnershipError('ASSET_IDS_INVALID', `Invalid asset id format: ${id.slice(0, 24)}`);
    }
    if (!out.includes(id)) out.push(id);
    if (out.length > max) {
      throw new AssetOwnershipError(
        'ASSET_LIMIT_EXCEEDED',
        `At most ${max} assets are allowed per chat/task.`,
      );
    }
  }
  return out;
}

export function parseAssetIdsJson(raw: string | null | undefined): string[] {
  if (!raw?.trim()) return [];
  try {
    return normalizeAssetIds(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function serializeAssetIdsJson(ids: string[]): string | null {
  const normalized = normalizeAssetIds(ids);
  return normalized.length ? JSON.stringify(normalized) : null;
}

/**
 * Assert every id is owned by userId, status=ready, MIME allowlisted.
 * Returns ordered owned refs (same order as input).
 */
export async function assertOwnedReadyAssets(
  db: D1Database,
  userId: string,
  assetIds: string[],
  opts?: { allowedMimes?: Set<string>; max?: number },
): Promise<OwnedAssetRef[]> {
  const ids = normalizeAssetIds(assetIds, opts?.max ?? MAX_CHAT_ASSET_IDS);
  if (ids.length === 0) return [];

  // Chat / Assistant default = document+image allowlist; callers may narrow (e.g. task images).
  const allowed = opts?.allowedMimes ?? ALLOWED_CHAT_MIMES;
  const out: OwnedAssetRef[] = [];

  for (const id of ids) {
    const row = await db
      .prepare(
        `SELECT id, mime_type, byte_size, status
         FROM assets
         WHERE id = ? AND user_id = ?
         LIMIT 1`,
      )
      .bind(id, userId)
      .first<{ id: string; mime_type: string; byte_size: number | null; status: string }>();

    if (!row) {
      throw new AssetOwnershipError(
        'ASSET_NOT_FOUND',
        'One or more assets were not found for this user.',
      );
    }
    if (row.status !== 'ready') {
      throw new AssetOwnershipError(
        'ASSET_NOT_READY',
        'One or more assets are not ready for use.',
      );
    }
    if (!allowed.has(row.mime_type)) {
      throw new AssetOwnershipError(
        'ASSET_MIME_NOT_ALLOWED',
        `MIME type not allowed for this flow: ${row.mime_type}`,
      );
    }
    out.push({
      id: row.id,
      mime_type: row.mime_type,
      byte_size: row.byte_size,
      status: row.status,
    });
  }

  return out;
}

/** Merge session + message asset ids (deduped, capped). */
export function mergeAssetIds(...lists: Array<string[] | undefined | null>): string[] {
  const out: string[] = [];
  for (const list of lists) {
    for (const id of list ?? []) {
      const t = typeof id === 'string' ? id.trim() : '';
      if (!t || out.includes(t)) continue;
      out.push(t);
      if (out.length >= MAX_CHAT_ASSET_IDS) return out;
    }
  }
  return out;
}

/** Map owned assets → IntentBrief input_artifacts (no prompt string scrape). */
export function inputArtifactsFromAssets(
  assets: OwnedAssetRef[],
): Array<{ kind: 'asset'; asset_id: string; mime?: string; role?: string }> {
  return assets.map((a, i) => ({
    kind: 'asset' as const,
    asset_id: a.id,
    mime: a.mime_type,
    role: i === 0 ? 'source_image' : `attachment_${i}`,
  }));
}

/**
 * Legacy dual-read: scrape `asset:id` from free text for old messages only.
 * Production writers must not rely on this.
 * Only keeps ids that pass the typed format (drops corrupt/short legacy tokens).
 */
export function legacyScrapeAssetIdsFromText(text: string): string[] {
  const ids: string[] = [];
  const re = /asset:([a-zA-Z0-9_-]+)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const id = m[1]!;
    if (!/^[a-zA-Z0-9_-]{8,128}$/.test(id)) continue;
    if (!ids.includes(id)) ids.push(id);
    if (ids.length >= MAX_CHAT_ASSET_IDS) break;
  }
  return ids;
}

/** ArtifactBus / PlanVerifier seed ids from owned asset_ids (not put into prompts). */
export function artifactSeedIdsFromAssets(assetIds: string[]): string[] {
  return normalizeAssetIds(assetIds).map((id) => `asset:${id}`);
}

/** initialAvailable = user_input + asset seeds. */
export function initialAvailableFromAssetIds(assetIds?: string[] | null): string[] {
  const seeds = assetIds?.length ? artifactSeedIdsFromAssets(assetIds) : [];
  return ['user_input', ...seeds];
}
