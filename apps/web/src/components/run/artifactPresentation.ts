export type ArtifactPresentationKind = 'image' | 'video' | 'audio' | 'document' | 'file';

type ArtifactCheckpoint = {
  step_order: number;
  artifact_id: string;
  mime: string;
};

const DOCUMENT_EXTENSIONS = new Set([
  'csv',
  'doc',
  'docx',
  'md',
  'pdf',
  'ppt',
  'pptx',
  'rtf',
  'txt',
  'xls',
  'xlsx',
  'zip',
]);

const MIME_ICON: Array<[string, string]> = [
  ['application/pdf', 'pdf'],
  ['wordprocessingml', 'doc'],
  ['msword', 'doc'],
  ['spreadsheetml', 'xls'],
  ['ms-excel', 'xls'],
  ['presentationml', 'ppt'],
  ['ms-powerpoint', 'ppt'],
  ['text/csv', 'csv'],
  ['markdown', 'md'],
  ['application/zip', 'zip'],
  ['application/x-zip', 'zip'],
  ['audio/mpeg', 'mp3'],
  ['audio/mp3', 'mp3'],
  ['audio/wav', 'wav'],
  ['audio/x-wav', 'wav'],
  ['video/mp4', 'mp4'],
  ['video/mpeg', 'mpeg'],
  ['image/png', 'png'],
  ['image/jpeg', 'jpg'],
  ['image/gif', 'gif'],
  ['image/svg+xml', 'svg'],
];

const SUPPORTED_ICON_EXTENSIONS = new Set([
  'csv',
  'doc',
  'gif',
  'jpg',
  'md',
  'mp3',
  'mp4',
  'mpeg',
  'pdf',
  'png',
  'ppt',
  'rtf',
  'svg',
  'txt',
  'wav',
  'xls',
  'zip',
]);

function extensionFromFilename(filename?: string | null): string {
  const clean = filename?.split(/[?#]/, 1)[0] ?? '';
  const dot = clean.lastIndexOf('.');
  return dot >= 0 ? clean.slice(dot + 1).toLowerCase() : '';
}

function normalizedMime(mime?: string | null): string {
  return (mime?.split(';', 1)[0] ?? '').trim().toLowerCase();
}

export function classifyArtifact(
  mime: string | null | undefined,
  filename?: string | null,
): ArtifactPresentationKind {
  const normalized = normalizedMime(mime);
  if (normalized.startsWith('image/')) return 'image';
  if (normalized.startsWith('video/')) return 'video';
  if (normalized.startsWith('audio/')) return 'audio';

  const extension = extensionFromFilename(filename);
  if (
    DOCUMENT_EXTENSIONS.has(extension) ||
    normalized.startsWith('text/') ||
    normalized.includes('pdf') ||
    normalized.includes('word') ||
    normalized.includes('sheet') ||
    normalized.includes('excel') ||
    normalized.includes('presentation') ||
    normalized.includes('powerpoint') ||
    normalized.includes('zip')
  ) {
    return 'document';
  }
  return 'file';
}

export function resolveFileIcon(
  mime: string | null | undefined,
  filename?: string | null,
): string {
  const extension = extensionFromFilename(filename);
  const normalizedExtension =
    extension === 'docx'
      ? 'doc'
      : extension === 'xlsx'
        ? 'xls'
        : extension === 'pptx'
          ? 'ppt'
          : extension === 'jpeg'
            ? 'jpg'
            : extension;
  if (SUPPORTED_ICON_EXTENSIONS.has(normalizedExtension)) {
    return `/file-icons/${normalizedExtension}.svg`;
  }

  const normalized = normalizedMime(mime);
  const match = MIME_ICON.find(([needle]) => normalized.includes(needle));
  return `/file-icons/${match?.[1] ?? 'file'}.svg`;
}

export function artifactFormatLabel(
  mime: string | null | undefined,
  filename?: string | null,
): string {
  const extension = extensionFromFilename(filename);
  if (extension) return extension.toUpperCase();
  const iconPath = resolveFileIcon(mime);
  return iconPath.slice(iconPath.lastIndexOf('/') + 1, -4).toUpperCase();
}

export function selectFinalArtifactIds({
  outputArtifactIds,
  checkpoints,
}: {
  outputArtifactIds: string[];
  checkpoints?: ArtifactCheckpoint[] | null;
}): string[] {
  if (outputArtifactIds.length === 0) return [];
  const outputSet = new Set(outputArtifactIds);
  const eligible = (checkpoints ?? []).filter((checkpoint) =>
    outputSet.has(checkpoint.artifact_id),
  );
  if (eligible.length === 0) return [outputArtifactIds[0]!];

  const finalStep = Math.max(...eligible.map((checkpoint) => checkpoint.step_order));
  const selected = eligible
    .filter((checkpoint) => checkpoint.step_order === finalStep)
    .map((checkpoint) => checkpoint.artifact_id);
  return outputArtifactIds.filter((id) => selected.includes(id));
}

function isMachineFilename(filename: string, artifactId: string): boolean {
  const stem = filename.replace(/\.[^.]+$/, '');
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  return stem === artifactId || uuid.test(stem) || stem.startsWith('art-');
}

function extensionForMime(mime: string | null | undefined): string {
  const icon = resolveFileIcon(mime);
  return icon.slice(icon.lastIndexOf('/') + 1, -4);
}

export function humanizeArtifactFilename(
  filename: string,
  artifactId: string,
  fallbackTitle: string | null | undefined,
  mime: string | null | undefined,
): string {
  if (!isMachineFilename(filename, artifactId)) return filename;
  const extension = extensionFromFilename(filename) || extensionForMime(mime);
  const readableTitle = fallbackTitle?.trim() || 'Crew result';
  return `${readableTitle}.${extension}`;
}
