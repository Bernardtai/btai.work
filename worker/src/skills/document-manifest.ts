/**
 * Typed document assembly manifest (Markdown + optional images).
 * Limits: ≤8 images, ≤5 MiB each, ≤20 MiB total.
 */

export const DOCX_MIME =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export type DocumentManifestImage = {
  artifact_id: string;
  mime: 'image/png' | 'image/jpeg';
  placement: { after_block: number };
  alt: string;
  /** inline (default) | after_section | full_page */
  layout?: 'inline' | 'after_section' | 'full_page';
  /** Loaded server-side from ArtifactBus/R2 — never client R2 keys. */
  bytes?: Uint8Array;
};

export type DocumentManifest = {
  version: 1;
  title: string;
  locale: 'en' | 'zh-TW' | 'zh-CN';
  markdown: string;
  images: DocumentManifestImage[];
};

export const DOCUMENT_MANIFEST_LIMITS = {
  maxImages: 8,
  maxImageBytes: 5 * 1024 * 1024,
  maxTotalImageBytes: 20 * 1024 * 1024,
} as const;

export function parseDocumentManifest(raw: unknown): DocumentManifest | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (r.version !== 1) return null;
  if (typeof r.title !== 'string' || typeof r.markdown !== 'string') return null;
  const locale =
    r.locale === 'en' || r.locale === 'zh-TW' || r.locale === 'zh-CN' ? r.locale : 'en';
  const imagesRaw = Array.isArray(r.images) ? r.images : [];
  if (imagesRaw.length > DOCUMENT_MANIFEST_LIMITS.maxImages) return null;

  const images: DocumentManifestImage[] = [];
  let total = 0;
  for (const item of imagesRaw) {
    if (!item || typeof item !== 'object') return null;
    const img = item as Record<string, unknown>;
    if (typeof img.artifact_id !== 'string') return null;
    if (img.mime !== 'image/png' && img.mime !== 'image/jpeg') return null;
    const placement = img.placement as { after_block?: unknown } | undefined;
    if (typeof placement?.after_block !== 'number' || placement.after_block < 0) return null;
    if (typeof img.alt !== 'string') return null;
    const bytes = img.bytes instanceof Uint8Array ? img.bytes : undefined;
    if (bytes) {
      if (bytes.byteLength > DOCUMENT_MANIFEST_LIMITS.maxImageBytes) return null;
      total += bytes.byteLength;
    }
    const layout =
      img.layout === 'inline' || img.layout === 'after_section' || img.layout === 'full_page'
        ? img.layout
        : undefined;
    images.push({
      artifact_id: img.artifact_id,
      mime: img.mime,
      placement: { after_block: placement.after_block },
      alt: img.alt.slice(0, 200),
      ...(layout ? { layout } : {}),
      ...(bytes ? { bytes } : {}),
    });
  }
  if (total > DOCUMENT_MANIFEST_LIMITS.maxTotalImageBytes) return null;

  return {
    version: 1,
    title: r.title.trim().slice(0, 200) || 'Document',
    locale,
    markdown: r.markdown,
    images,
  };
}

export function manifestFromMarkdown(
  markdown: string,
  opts: {
    title?: string;
    locale?: DocumentManifest['locale'];
    images?: DocumentManifestImage[];
  } = {},
): DocumentManifest {
  return {
    version: 1,
    title: opts.title?.trim() || 'Document',
    locale: opts.locale ?? 'en',
    markdown,
    images: opts.images ?? [],
  };
}
