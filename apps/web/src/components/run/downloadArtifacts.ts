import { API_BASE, filenameForArtifactDownload } from '../../lib/api';
import { buildStoreZip } from './zipStore';

function toArrayBuffer(data: Uint8Array): ArrayBuffer {
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
}

export type FetchedArtifact = {
  id: string;
  mime: string;
  filename: string;
  bytes: Uint8Array;
  blob: Blob;
};

export async function fetchArtifactBytes(artifactId: string): Promise<FetchedArtifact> {
  const response = await fetch(
    `${API_BASE}/artifacts/${encodeURIComponent(artifactId)}/download`,
    { credentials: 'include' },
  );
  if (!response.ok) {
    throw new Error(`Download failed (${response.status})`);
  }
  const buffer = await response.arrayBuffer();
  const mime =
    response.headers.get('Content-Type')?.split(';')[0]?.trim() ||
    'application/octet-stream';
  const filename = filenameForArtifactDownload(
    artifactId,
    response.headers.get('Content-Disposition'),
    mime,
  );
  const bytes = new Uint8Array(buffer);
  return {
    id: artifactId,
    mime,
    filename,
    bytes,
    blob: new Blob([toArrayBuffer(bytes)], { type: mime }),
  };
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Download one artifact, or zip when multiple. */
export async function downloadArtifacts(artifactIds: string[]): Promise<void> {
  if (artifactIds.length === 0) {
    throw new Error('No artifacts');
  }
  if (artifactIds.length === 1) {
    const file = await fetchArtifactBytes(artifactIds[0]!);
    triggerBlobDownload(file.blob, file.filename);
    return;
  }

  const files = await Promise.all(artifactIds.map((id) => fetchArtifactBytes(id)));
  const zipBytes = buildStoreZip(
    files.map((f) => ({ name: f.filename, data: f.bytes })),
  );
  triggerBlobDownload(
    new Blob([toArrayBuffer(zipBytes)], { type: 'application/zip' }),
    'crew-result.zip',
  );
}
