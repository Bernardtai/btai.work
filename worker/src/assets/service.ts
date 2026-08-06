import { MIME_ALLOWLIST } from './mime-allowlist';

export { MIME_ALLOWLIST };

export interface AssetRecord {
  id: string;
  status: 'uploading' | 'ready' | 'deleted';
  mime_type: string;
  byte_size?: number | null;
  download_url?: string | null;
}

export function validateUploadIntent(input: {
  purpose: string;
  mime_type: string;
  byte_size: number;
}) {
  const rule = MIME_ALLOWLIST[input.mime_type];
  if (!rule) {
    throw new Error('MIME_NOT_ALLOWED');
  }
  if (!rule.purpose.includes(input.purpose)) {
    throw new Error('PURPOSE_NOT_ALLOWED');
  }
  if (input.byte_size <= 0 || input.byte_size > rule.maxBytes) {
    throw new Error('BYTE_SIZE_INVALID');
  }
}

export async function createUploadIntent(
  db: D1Database,
  assetsBucket: R2Bucket,
  publicApiUrl: string,
  userId: string,
  input: {
    purpose: string;
    mime_type: string;
    byte_size: number;
    filename?: string;
  },
) {
  validateUploadIntent(input);

  const assetId = crypto.randomUUID();
  const objectKey = `users/${userId}/assets/${assetId}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 15 * 60 * 1000);

  await db
    .prepare(
      `INSERT INTO assets (id, user_id, object_key, mime_type, byte_size, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'uploading', ?)`,
    )
    .bind(assetId, userId, objectKey, input.mime_type, input.byte_size, now.toISOString())
    .run();

  const uploadUrl = `${publicApiUrl.replace(/\/$/, '')}/v1/assets/${assetId}/upload`;

  return {
    asset_id: assetId,
    upload_url: uploadUrl,
    expires_at: expiresAt.toISOString(),
    headers: {
      'Content-Type': input.mime_type,
    },
    object_key: objectKey,
    bucket: assetsBucket,
  };
}

export async function completeAssetUpload(
  db: D1Database,
  assetsBucket: R2Bucket,
  publicApiUrl: string,
  userId: string,
  assetId: string,
) {
  const row = await db
    .prepare(
      `SELECT id, object_key, mime_type, byte_size, status
       FROM assets
       WHERE id = ? AND user_id = ?
       LIMIT 1`,
    )
    .bind(assetId, userId)
    .first<{
      id: string;
      object_key: string;
      mime_type: string;
      byte_size: number | null;
      status: string;
    }>();

  if (!row) {
    throw new Error('ASSET_NOT_FOUND');
  }

  // Fail closed: never mark ready without an R2 object (no blob-only / mock path).
  const object = await assetsBucket.get(row.object_key);
  if (!object) {
    throw new Error('ASSET_OBJECT_MISSING');
  }

  const byteSize =
    typeof (object as { size?: number }).size === 'number'
      ? (object as { size: number }).size
      : row.byte_size;

  const now = new Date().toISOString();
  await db
    .prepare(
      `UPDATE assets
       SET status = 'ready', ready_at = ?, byte_size = COALESCE(?, byte_size)
       WHERE id = ? AND user_id = ?`,
    )
    .bind(now, byteSize, assetId, userId)
    .run();

  return {
    id: row.id,
    status: 'ready' as const,
    mime_type: row.mime_type,
    byte_size: byteSize,
    download_url: `${publicApiUrl.replace(/\/$/, '')}/v1/assets/${assetId}/download`,
  };
}

export async function getAsset(
  db: D1Database,
  publicApiUrl: string,
  userId: string,
  assetId: string,
): Promise<AssetRecord | null> {
  const row = await db
    .prepare(
      `SELECT id, status, mime_type, byte_size
       FROM assets
       WHERE id = ? AND user_id = ?
       LIMIT 1`,
    )
    .bind(assetId, userId)
    .first<{
      id: string;
      status: 'uploading' | 'ready' | 'deleted';
      mime_type: string;
      byte_size: number | null;
    }>();

  if (!row) return null;

  return {
    id: row.id,
    status: row.status,
    mime_type: row.mime_type,
    byte_size: row.byte_size,
    download_url:
      row.status === 'ready'
        ? `${publicApiUrl.replace(/\/$/, '')}/v1/assets/${assetId}/download`
        : null,
  };
}
