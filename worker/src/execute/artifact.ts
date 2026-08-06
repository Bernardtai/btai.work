export async function writeTextArtifact(
  assets: R2Bucket | undefined,
  artifactKey: string,
  text: string,
  mime = 'text/markdown; charset=utf-8',
): Promise<string> {
  if (assets) {
    await assets.put(artifactKey, new TextEncoder().encode(text), {
      httpMetadata: { contentType: mime },
    });
  }
  return artifactKey;
}

function extensionForMime(mime: string): string {
  const base = mime.split(';')[0]?.trim().toLowerCase() ?? '';
  if (base === 'application/pdf') return 'pdf';
  if (
    base ===
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return 'docx';
  }
  if (base === 'video/mp4') return 'mp4';
  if (base.includes('markdown')) return 'md';
  if (base.startsWith('text/')) return 'txt';
  return 'bin';
}

export function researchArtifactKey(
  workerId: string,
  prefix = 'artifacts',
  mime = 'text/markdown; charset=utf-8',
): string {
  const safe = workerId.replace(/[^a-zA-Z0-9._-]+/g, '_');
  const ext = extensionForMime(mime);
  return `${prefix.replace(/\/$/, '')}/research/${safe}/${Date.now()}.${ext}`;
}
