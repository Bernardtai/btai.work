/**
 * Resolve chat/crew list file-icon from structured metadata only.
 * Never infer from title / free-text language keywords.
 */

export const CHAT_OUTPUT_ICON_FALLBACK = 'md';
export const CHAT_OUTPUT_ICON_BASE = '/file-icons';

/** Icons we ship under apps/web/public/file-icons (safe web SVGs). */
export const CHAT_OUTPUT_ICON_KEYS = new Set([
  'ai',
  'avi',
  'css',
  'csv',
  'dmg',
  'doc',
  'epub',
  'exe',
  'gif',
  'html',
  'jpg',
  'json',
  'md',
  'mkv',
  'mov',
  'mp3',
  'mp4',
  'mpeg',
  'obj',
  'pdf',
  'png',
  'ppt',
  'psd',
  'py',
  'rtf',
  'svg',
  'txt',
  'wav',
  'xls',
  'xml',
  'zip',
]);

export type ChatOutputArtifactHint = {
  mime_type?: string | null;
  filename?: string | null;
};

export type ChatOutputCrewPlanStepHint = {
  expected_output?: string | null;
  writes?: string[] | null;
  /** From worker io_contract.output_mimes[0] when available. */
  output_mime?: string | null;
};

export type ChatOutputBriefHint = {
  deliverable?: string | null;
  deliverables?: string[] | null;
  constraints?: { format?: string | null } | null;
};

/**
 * Structured hints in priority order (a→e). Callers supply only authoritative fields.
 */
export type ChatOutputTypeHints = {
  /** (a) Latest succeeded final artifact. */
  finalArtifact?: ChatOutputArtifactHint | null;
  /** (b) Active / latest task expected output (modality id or mime). */
  taskExpectedOutput?: string | null;
  /** (c) Persisted crew plan final step contract. */
  crewPlanFinalStep?: ChatOutputCrewPlanStepHint | null;
  /** (d) IntentBrief / SessionBrief deliverable. */
  brief?: ChatOutputBriefHint | null;
};

export type ResolvedChatOutputType = {
  /** Icon stem without path/extension, e.g. `pdf`. */
  iconKey: string;
  /** Best-effort mime when known. */
  mimeType: string | null;
  /** Semantic type key when mime is unknown (pdf|image|video|markdown|…). */
  expectedOutputType: string | null;
};

function normalizeMime(mime?: string | null): string {
  return (mime?.split(';', 1)[0] ?? '').trim().toLowerCase();
}

function extensionFromFilename(filename?: string | null): string {
  const clean = filename?.split(/[?#]/, 1)[0] ?? '';
  const dot = clean.lastIndexOf('.');
  return dot >= 0 ? clean.slice(dot + 1).toLowerCase() : '';
}

function normalizeIconKey(raw: string): string {
  const key =
    raw === 'docx'
      ? 'doc'
      : raw === 'xlsx'
        ? 'xls'
        : raw === 'pptx'
          ? 'ppt'
          : raw === 'jpeg'
            ? 'jpg'
            : raw === 'markdown'
              ? 'md'
              : raw;
  return CHAT_OUTPUT_ICON_KEYS.has(key) ? key : CHAT_OUTPUT_ICON_FALLBACK;
}

/** Map MIME → icon stem. Unknown → null (caller continues priority chain). */
export function iconKeyFromMime(mime?: string | null): string | null {
  const normalized = normalizeMime(mime);
  if (!normalized) return null;

  if (normalized === 'application/pdf' || normalized.endsWith('/pdf')) return 'pdf';
  if (normalized === 'image/png') return 'png';
  if (normalized === 'image/jpeg' || normalized === 'image/jpg') return 'jpg';
  if (normalized === 'image/gif') return 'gif';
  if (normalized === 'image/svg+xml') return 'svg';
  if (normalized.startsWith('image/')) return 'png';
  if (normalized === 'video/mp4') return 'mp4';
  if (normalized === 'video/x-matroska' || normalized === 'video/mkv') return 'mkv';
  if (normalized === 'video/quicktime') return 'mov';
  if (normalized === 'video/mpeg' || normalized === 'video/mpg') return 'mpeg';
  if (normalized === 'video/x-msvideo' || normalized === 'video/avi') return 'avi';
  if (normalized.startsWith('video/')) return 'mp4';
  if (normalized === 'text/plain') return 'txt';
  if (normalized === 'text/markdown' || normalized === 'text/x-markdown') return 'md';
  if (normalized === 'text/html') return 'html';
  if (normalized === 'text/css') return 'css';
  if (normalized === 'text/csv' || normalized === 'application/csv') return 'csv';
  if (normalized === 'text/xml' || normalized === 'application/xml') return 'xml';
  if (normalized.startsWith('text/')) return 'md';
  if (
    normalized === 'application/zip' ||
    normalized === 'application/x-zip-compressed' ||
    normalized === 'application/x-zip'
  ) {
    return 'zip';
  }
  if (normalized.includes('wordprocessingml') || normalized === 'application/msword') return 'doc';
  if (normalized.includes('spreadsheetml') || normalized.includes('ms-excel')) return 'xls';
  if (normalized.includes('presentationml') || normalized.includes('ms-powerpoint')) return 'ppt';
  if (normalized === 'audio/mpeg' || normalized === 'audio/mp3') return 'mp3';
  if (normalized === 'audio/wav' || normalized === 'audio/x-wav') return 'wav';
  if (normalized === 'application/json' || normalized.endsWith('+json')) return 'json';
  if (normalized.includes('postscript') || normalized === 'application/illustrator') return 'ai';
  if (normalized === 'application/x-msdownload' || normalized === 'application/vnd.microsoft.portable-executable') {
    return 'exe';
  }

  return null;
}

/** Map structured deliverable / expected_output token → icon stem. */
export function iconKeyFromExpectedType(raw?: string | null): string | null {
  if (!raw?.trim()) return null;
  const token = raw.trim().toLowerCase();

  // Already a mime?
  const fromMime = iconKeyFromMime(token);
  if (fromMime) return fromMime;

  // Extension-like
  if (token.startsWith('.')) {
    return normalizeIconKey(token.slice(1));
  }
  if (/^[a-z0-9]{1,8}$/.test(token) && CHAT_OUTPUT_ICON_KEYS.has(token)) {
    return token;
  }

  switch (token) {
    case 'pdf':
    case 'document':
    case 'documents':
      return 'pdf';
    case 'image':
    case 'images':
    case 'png':
    case 'wallpaper':
      return 'png';
    case 'jpeg':
    case 'jpg':
      return 'jpg';
    case 'gif':
      return 'gif';
    case 'video':
    case 'videos':
    case 'mp4':
    case 'i2v':
      return 'mp4';
    case 'mkv':
    case 'matroska':
      return 'mkv';
    case 'markdown':
    case 'md':
    case 'text':
    case 'research':
    case 'custom':
      return 'md';
    case 'txt':
    case 'plain':
      return 'txt';
    case 'docx':
    case 'doc':
    case 'word':
      return 'doc';
    case 'zip':
    case 'archive':
      return 'zip';
    case 'xlsx':
    case 'xls':
    case 'sheet':
      return 'xls';
    case 'pptx':
    case 'ppt':
    case 'slides':
      return 'ppt';
    default:
      return null;
  }
}

function resolveFromArtifact(artifact?: ChatOutputArtifactHint | null): ResolvedChatOutputType | null {
  if (!artifact) return null;
  const mime = normalizeMime(artifact.mime_type) || null;
  const ext = extensionFromFilename(artifact.filename);
  const fromExt = ext ? normalizeIconKey(ext === 'jpeg' ? 'jpg' : ext) : null;
  const fromMime = iconKeyFromMime(mime);
  // Prefer mime when present; filename extension only as structured artifact metadata.
  const iconKey = fromMime ?? (fromExt && CHAT_OUTPUT_ICON_KEYS.has(fromExt) ? fromExt : null);
  if (!iconKey) return null;
  return {
    iconKey,
    mimeType: mime,
    expectedOutputType: iconKey,
  };
}

function resolveFromExpected(raw?: string | null): ResolvedChatOutputType | null {
  const iconKey = iconKeyFromExpectedType(raw);
  if (!iconKey) return null;
  const mime = iconKeyFromMime(raw?.trim().toLowerCase() ?? null)
    ? normalizeMime(raw)
    : mimeForIconKey(iconKey);
  return {
    iconKey,
    mimeType: mime,
    expectedOutputType: (raw?.trim().toLowerCase() || iconKey).slice(0, 64),
  };
}

function mimeForIconKey(iconKey: string): string | null {
  switch (iconKey) {
    case 'pdf':
      return 'application/pdf';
    case 'png':
      return 'image/png';
    case 'jpg':
      return 'image/jpeg';
    case 'gif':
      return 'image/gif';
    case 'mp4':
      return 'video/mp4';
    case 'mkv':
      return 'video/x-matroska';
    case 'txt':
      return 'text/plain';
    case 'md':
      return 'text/markdown';
    case 'zip':
      return 'application/zip';
    default:
      return null;
  }
}

function resolveFromCrewStep(step?: ChatOutputCrewPlanStepHint | null): ResolvedChatOutputType | null {
  if (!step) return null;
  const fromMime = resolveFromArtifact({ mime_type: step.output_mime });
  if (fromMime) return fromMime;
  const fromExpected = resolveFromExpected(step.expected_output);
  if (fromExpected) return fromExpected;
  // writes are artifact slot ids (e.g. step_1_output) — not used for type inference.
  return null;
}

function resolveFromBrief(brief?: ChatOutputBriefHint | null): ResolvedChatOutputType | null {
  if (!brief) return null;
  const format = brief.constraints?.format;
  const fromFormat = resolveFromExpected(format);
  if (fromFormat) return fromFormat;

  const list = [
    ...(brief.deliverable ? [brief.deliverable] : []),
    ...(brief.deliverables ?? []),
  ];
  for (const item of list) {
    const resolved = resolveFromExpected(item);
    if (resolved) return resolved;
  }
  return null;
}

/**
 * Single pure resolver: artifact → task expected → crew plan → brief → md.
 */
export function resolveChatOutputType(hints: ChatOutputTypeHints = {}): ResolvedChatOutputType {
  return (
    resolveFromArtifact(hints.finalArtifact) ??
    resolveFromExpected(hints.taskExpectedOutput) ??
    resolveFromCrewStep(hints.crewPlanFinalStep) ??
    resolveFromBrief(hints.brief) ?? {
      iconKey: CHAT_OUTPUT_ICON_FALLBACK,
      mimeType: null,
      expectedOutputType: null,
    }
  );
}

export function chatOutputIconSrc(iconKey?: string | null): string {
  const key = normalizeIconKey((iconKey ?? CHAT_OUTPUT_ICON_FALLBACK).toLowerCase());
  return `${CHAT_OUTPUT_ICON_BASE}/${key}.svg`;
}

/** Consumer helper: map additive list API fields → icon URL. */
export function resolveChatListIconSrc(input: {
  output_mime_type?: string | null;
  expected_output_type?: string | null;
  filename?: string | null;
}): string {
  const resolved = resolveChatOutputType({
    finalArtifact: {
      mime_type: input.output_mime_type,
      filename: input.filename,
    },
    taskExpectedOutput: input.expected_output_type,
  });
  return chatOutputIconSrc(resolved.iconKey);
}
