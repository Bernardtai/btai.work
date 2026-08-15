import type { SkillHandler, SkillRunOutcome } from '../types';
import {
  DOCX_MIME,
  manifestFromMarkdown,
  parseDocumentManifest,
  type DocumentManifest,
} from '../document-manifest';
import { assembleManifestToPdf } from './pdf-illustrated';
import { assembleMarkdownToDocx } from './docx-from-markdown';
import { assembleMarkdownToXlsx, XLSX_MIME } from './xlsx-from-markdown';
import { assembleMarkdownToPptx, PPTX_MIME } from './pptx-from-markdown';
import { isConfigSupported } from '../runtime-capabilities';
import { detectPlannerContentLocale } from '../../planner/language';
import {
  loadCjkFont,
  CjkFontUnavailableError,
  CJK_FONT_R2_KEY,
} from './pdf-font-loader';
import { hasCjkCharacters } from './pdf-cjk-font';
import { resolvePdfTitle } from './pdf-markdown-sanitize';

const ASSEMBLE_FORMATS = new Set(['pdf', 'docx', 'xlsx', 'pptx']);

export const documentAssembleHandler: SkillHandler = {
  skill_id: 'skill.document.assemble',
  runtime: 'worker',
  default_credits: 10,
  async run(ctx) {
    const credits = ctx.flat_credits ?? this.default_credits;
    const format = String(ctx.config.output_format ?? 'pdf');

    if (!ASSEMBLE_FORMATS.has(format)) {
      return {
        ok: false,
        skill_id: this.skill_id,
        code: 'unsupported_config',
        message: `Assemble runtime supports pdf|docx|xlsx|pptx; got ${format}`,
        details: { output_format: format },
      };
    }

    if (!isConfigSupported(this.skill_id, { ...ctx.config, output_format: format })) {
      if (format === 'docx' || format === 'xlsx' || format === 'pptx') {
        // fall through — registry may lag one release
      } else if (ctx.config.embed_images === true && format === 'pdf') {
        // Illustrated PDF allowed when images are actually provided in manifest.
      } else {
        return {
          ok: false,
          skill_id: this.skill_id,
          code: 'unsupported_config',
          message: 'Requested config is not runtime-supported.',
          details: { config: ctx.config },
        };
      }
    }

    let manifest: DocumentManifest | null = null;
    if (ctx.input.manifest && typeof ctx.input.manifest === 'object') {
      manifest = parseDocumentManifest(ctx.input.manifest);
      if (!manifest) {
        return {
          ok: false,
          skill_id: this.skill_id,
          code: 'invalid_input',
          message: 'Invalid DocumentManifest.',
        };
      }
    } else {
      const markdown =
        typeof ctx.input.markdown === 'string'
          ? ctx.input.markdown
          : typeof ctx.input.text === 'string'
            ? ctx.input.text
            : typeof ctx.input.content === 'string'
              ? ctx.input.content
              : null;

      if (markdown == null || !markdown.trim()) {
        return {
          ok: false,
          skill_id: this.skill_id,
          code: 'invalid_input',
          message: 'document.assemble requires markdown, text, or manifest input.',
        };
      }

      const title =
        typeof ctx.input.title === 'string'
          ? ctx.input.title
          : typeof ctx.config.title === 'string'
            ? ctx.config.title
            : undefined;
      const locale =
        typeof ctx.config.locale === 'string' &&
        (ctx.config.locale === 'en' ||
          ctx.config.locale === 'zh-TW' ||
          ctx.config.locale === 'zh-CN')
          ? ctx.config.locale
          : detectPlannerContentLocale(`${title ?? ''}
${markdown}`);

      const imagesRaw = Array.isArray(ctx.input.images) ? ctx.input.images : [];
      const images = imagesRaw
        .map((raw, i) => {
          if (!raw || typeof raw !== 'object') return null;
          const row = raw as Record<string, unknown>;
          const mime = row.mime === 'image/png' || row.mime === 'image/jpeg' ? row.mime : null;
          const bytes =
            row.bytes instanceof Uint8Array
              ? row.bytes
              : typeof row.bytes_base64 === 'string'
                ? Uint8Array.from(atob(row.bytes_base64), (c) => c.charCodeAt(0))
                : undefined;
          if (!mime || !bytes) return null;
          return {
            artifact_id: typeof row.artifact_id === 'string' ? row.artifact_id : `img_${i}`,
            mime: mime as 'image/png' | 'image/jpeg',
            placement: {
              after_block:
                typeof (row.placement as { after_block?: number } | undefined)?.after_block ===
                'number'
                  ? (row.placement as { after_block: number }).after_block
                  : i,
            },
            alt: typeof row.alt === 'string' ? row.alt : `image ${i + 1}`,
            bytes,
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));

      manifest = manifestFromMarkdown(markdown, { title, locale, images });
    }

    manifest = {
      ...manifest,
      title: resolvePdfTitle(manifest.title, manifest.markdown),
    };

    const pageSize =
      ctx.config.page_size === 'letter' || ctx.config.page_size === 'a4'
        ? ctx.config.page_size
        : 'a4';

    if (format === 'docx') {
      const bytes = assembleMarkdownToDocx(manifest);
      const hasImages = manifest.images.some((i) => i.bytes && i.bytes.byteLength > 0);
      return {
        ok: true,
        skill_id: this.skill_id,
        runtime_status: 'ready',
        artifact: {
          mime: DOCX_MIME,
          bytes,
          meta: {
            output_format: 'docx',
            byte_length: bytes.byteLength,
            illustrated: hasImages,
            image_count: manifest.images.filter((i) => i.bytes).length,
          },
        },
        usage: {
          credits,
          unit: 'job',
          unit_count: 1,
          skill_id: this.skill_id,
        },
        warnings: [],
        config: {
          output_format: 'docx',
          page_size: pageSize,
          locale: manifest.locale,
          title: manifest.title,
          embed_images: hasImages,
        },
      } satisfies SkillRunOutcome;
    }

    if (format === 'xlsx') {
      const bytes = assembleMarkdownToXlsx(manifest);
      return {
        ok: true,
        skill_id: this.skill_id,
        runtime_status: 'ready',
        artifact: {
          mime: XLSX_MIME,
          bytes,
          meta: {
            output_format: 'xlsx',
            byte_length: bytes.byteLength,
            note: 'Structured XLSX from markdown tables/lines (no macros).',
          },
        },
        usage: { credits, unit: 'job', unit_count: 1, skill_id: this.skill_id },
        warnings: [],
        config: {
          output_format: 'xlsx',
          locale: manifest.locale,
          title: manifest.title,
        },
      } satisfies SkillRunOutcome;
    }

    if (format === 'pptx') {
      const bytes = assembleMarkdownToPptx(manifest);
      return {
        ok: true,
        skill_id: this.skill_id,
        runtime_status: 'ready',
        artifact: {
          mime: PPTX_MIME,
          bytes,
          meta: {
            output_format: 'pptx',
            byte_length: bytes.byteLength,
            note: 'Structured PPTX text slides from markdown (no charts/theme polish).',
          },
        },
        usage: { credits, unit: 'job', unit_count: 1, skill_id: this.skill_id },
        warnings: [],
        config: {
          output_format: 'pptx',
          locale: manifest.locale,
          title: manifest.title,
        },
      } satisfies SkillRunOutcome;
    }

    const contentHasCjk =
      hasCjkCharacters(manifest.markdown) || hasCjkCharacters(manifest.title);

    let cjkFontData: Uint8Array | undefined;
    let fontSource: 'r2' | 'bundled' | undefined;
    if (contentHasCjk) {
      try {
        const fontResult = await loadCjkFont(ctx.host?.assets);
        cjkFontData = fontResult.data;
        fontSource = fontResult.source;
      } catch (err) {
        const message =
          err instanceof CjkFontUnavailableError
            ? err.message
            : `CJK font load failed (${CJK_FONT_R2_KEY})`;
        console.error('[document.assemble]', message, err);
        return {
          ok: false,
          skill_id: this.skill_id,
          code: 'runtime_unavailable',
          message,
          details: { font_key: CJK_FONT_R2_KEY, reason: CjkFontUnavailableError.name },
        };
      }
    }

    const bytes = await assembleManifestToPdf(manifest, { cjkFontData });
    const embeddable = manifest.images.filter(
      (i) =>
        (i.mime === 'image/jpeg' || i.mime === 'image/png') &&
        i.bytes &&
        i.bytes.byteLength > 0,
    );
    const hasImages = embeddable.length > 0;
    const fontEmbedded = Boolean(cjkFontData);
    return {
      ok: true,
      skill_id: this.skill_id,
      runtime_status: 'ready',
      artifact: {
        mime: 'application/pdf',
        bytes,
        meta: {
          output_format: 'pdf',
          byte_length: bytes.byteLength,
          page_size: pageSize,
          illustrated: hasImages,
          image_count: embeddable.length,
          font_embedded: fontEmbedded,
          font_source: fontSource,
          note: hasImages
            ? 'Illustrated PDF with JPEG DCTDecode and/or PNG FlateDecode XObjects.'
            : 'Text PDF assemble (markdown headings/lists).',
        },
      },
      usage: {
        credits,
        unit: 'job',
        unit_count: 1,
        skill_id: this.skill_id,
      },
      warnings: [],
      config: {
        output_format: 'pdf',
        page_size: pageSize,
        locale: manifest.locale,
        title: manifest.title,
        embed_images: hasImages,
      },
    } satisfies SkillRunOutcome;
  },
};
