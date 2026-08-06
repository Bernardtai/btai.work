export type ArtifactDownloadMeta = {
  artifact_id: string;
  artifact_type: string;
  version: number;
  object_key: string;
  mime_type: string;
  filename: string;
};

/** Exported for unit tests — maps artifact_type + mime → download extension. */
export function extensionFor(artifactType: string, mimeType: string): string {
  const mime = (mimeType.split(';')[0] ?? mimeType).trim().toLowerCase();
  const type = artifactType.trim().toLowerCase();

  if (
    type === 'video_mp4' ||
    type === 'video' ||
    mime === 'video/mp4' ||
    mime.startsWith('video/')
  ) {
    return 'mp4';
  }
  if (type === 'pdf' || mime === 'application/pdf' || mime.includes('pdf')) {
    return 'pdf';
  }
  if (
    type === 'docx' ||
    mime ===
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    mime.includes('wordprocessingml')
  ) {
    return 'docx';
  }
  if (type === 'markdown' || mime.includes('markdown')) {
    return 'md';
  }
  if (mime.startsWith('image/')) {
    const subtype = mime.slice('image/'.length).replace(/\+.*$/, '');
    if (subtype === 'jpeg') return 'jpg';
    if (subtype && /^[a-z0-9]+$/i.test(subtype)) return subtype;
  }
  if (type === 'text' || mime.startsWith('text/')) return 'txt';
  return 'bin';
}

/**
 * Resolve latest artifact version for the owning user.
 * Missing artifact or wrong owner → null (caller maps to unified 404).
 */
export async function getOwnedLatestArtifactVersion(
  db: D1Database,
  userId: string,
  artifactId: string,
): Promise<ArtifactDownloadMeta | null> {
  const row = await db
    .prepare(
      `SELECT a.id AS artifact_id, a.artifact_type, v.version, v.object_key, v.mime_type
       FROM artifacts a
       INNER JOIN artifact_versions v ON v.artifact_id = a.id
       WHERE a.id = ? AND a.user_id = ? AND a.status = 'active'
       ORDER BY v.version DESC
       LIMIT 1`,
    )
    .bind(artifactId, userId)
    .first<{
      artifact_id: string;
      artifact_type: string;
      version: number;
      object_key: string;
      mime_type: string | null;
    }>();

  if (!row) return null;

  const mime = row.mime_type || 'application/octet-stream';
  const ext = extensionFor(row.artifact_type, mime);

  return {
    artifact_id: row.artifact_id,
    artifact_type: row.artifact_type,
    version: row.version,
    object_key: row.object_key,
    mime_type: mime,
    filename: `${row.artifact_id}.${ext}`,
  };
}

/**
 * Stream owned artifact bytes from R2. Never accepts client-supplied object keys.
 * Returns null when metadata or R2 object is missing.
 */
export async function openOwnedArtifactObject(
  db: D1Database,
  assets: R2Bucket,
  userId: string,
  artifactId: string,
): Promise<{ meta: ArtifactDownloadMeta; object: R2ObjectBody } | null> {
  const meta = await getOwnedLatestArtifactVersion(db, userId, artifactId);
  if (!meta) return null;

  const object = await assets.get(meta.object_key);
  if (!object) return null;

  return { meta, object };
}
