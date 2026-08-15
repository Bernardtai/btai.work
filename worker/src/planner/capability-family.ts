/**
 * Capability families + next-slot script (TypeScript owns the interview).
 * GLM only patches brief + phrases the server-chosen slot.
 */

import {
  isFamilyPlaceholderTopic,
  isIllustrationFlagOnly,
  textHasAspect,
  textHasImageFormat,
  textHasRestyle,
} from './lock-goals-from-text';
import type { SemanticSkeletonResult } from './modality-compiler';
import type { SessionBrief } from './session-brief';
import type { PlannerBriefField } from './types';

export type CapabilityFamily =
  | 'compose_document'
  | 'compose_text'
  | 'generate_still'
  | 'transform_still'
  | 'generate_motion'
  | 'transform_av'
  | 'extract_ingest';

export type BriefAssetState = {
  ready_image: boolean;
  ready_video: boolean;
  ready_document: boolean;
};

export function emptyAssetState(): BriefAssetState {
  return { ready_image: false, ready_video: false, ready_document: false };
}

export function briefAssetStateFromMimes(mimes: readonly string[]): BriefAssetState {
  const state = emptyAssetState();
  for (const raw of mimes) {
    const mime = raw.trim().toLowerCase();
    if (/^image\/(png|jpeg|jpg|webp)$/i.test(mime)) state.ready_image = true;
    if (mime.startsWith('video/')) state.ready_video = true;
    if (
      mime === 'application/pdf' ||
      mime.includes('wordprocessingml') ||
      mime.includes('presentationml') ||
      mime.includes('spreadsheetml') ||
      mime === 'text/markdown' ||
      mime === 'text/plain' ||
      mime.endsWith('/docx') ||
      mime.endsWith('/pptx') ||
      mime.endsWith('/xlsx')
    ) {
      state.ready_document = true;
    }
  }
  return state;
}

export type CrewRole =
  | 'researcher'
  | 'writer'
  | 'designer'
  | 'assembler'
  | 'image_editor'
  | 'image_converter'
  | 'image_extender'
  | 'animator'
  | 'video_processor'
  | 'document_intelligence';

export type WorkerBudget = {
  family: CapabilityFamily;
  min: number;
  max: number;
  roles: CrewRole[];
  output_mime: string;
};

function briefScanBlob(brief: SessionBrief, extra = ''): string {
  return [
    extra,
    brief.deliverable,
    brief.content_topic,
    brief.style_media,
    brief.scale,
    brief.constraints.format,
    brief.constraints.aspect,
    ...brief.deliverables,
  ]
    .filter(Boolean)
    .join(' ');
}

export function isCropConvertOnly(brief: SessionBrief, userText = ''): boolean {
  const g = brief.goals;
  if (!g.transform || !g.image || g.document || g.video || g.research) return false;
  const blob = briefScanBlob(brief, userText);
  if (textHasRestyle(blob)) return false;
  const hasAspect = Boolean(brief.constraints.aspect?.trim()) || textHasAspect(blob);
  const hasFormat = textHasImageFormat(blob) ||
    /^(jpe?g|png|webp)$/i.test((brief.constraints.format ?? '').trim());
  return hasAspect || hasFormat;
}

export function workerBudgetFor(
  family: CapabilityFamily,
  brief: SessionBrief,
  _assets: BriefAssetState = emptyAssetState(),
): WorkerBudget {
  void _assets;
  const research = brief.goals.research;
  const image = brief.goals.image;
  switch (family) {
    case 'compose_document': {
      if (research && !image) {
        return {
          family,
          min: 3,
          max: 3,
          roles: ['researcher', 'writer', 'assembler'],
          output_mime: documentOutputMime(brief),
        };
      }
      if (research && image) {
        return {
          family,
          min: 4,
          max: 4,
          roles: ['researcher', 'writer', 'designer', 'assembler'],
          output_mime: documentOutputMime(brief),
        };
      }
      if (!research && image) {
        return {
          family,
          min: 3,
          max: 3,
          roles: ['writer', 'designer', 'assembler'],
          output_mime: documentOutputMime(brief),
        };
      }
      return {
        family,
        min: 2,
        max: 2,
        roles: ['writer', 'assembler'],
        output_mime: documentOutputMime(brief),
      };
    }
    case 'compose_text':
      return research
        ? {
            family,
            min: 2,
            max: 2,
            roles: ['researcher', 'writer'],
            output_mime: 'text/markdown',
          }
        : { family, min: 1, max: 1, roles: ['writer'], output_mime: 'text/markdown' };
    case 'generate_still':
      return { family, min: 1, max: 1, roles: ['designer'], output_mime: 'image/png' };
    case 'transform_still':
      if (isCropConvertOnly(brief)) {
        const fmt = (brief.constraints.format ?? 'jpeg').toLowerCase();
        const mime =
          fmt === 'png' ? 'image/png' : fmt === 'webp' ? 'image/webp' : 'image/jpeg';
        return { family, min: 1, max: 1, roles: ['image_converter'], output_mime: mime };
      }
      return { family, min: 1, max: 2, roles: ['image_editor'], output_mime: 'image/png' };
    case 'generate_motion':
      return { family, min: 1, max: 2, roles: ['animator'], output_mime: 'video/mp4' };
    case 'transform_av':
      return { family, min: 1, max: 1, roles: ['video_processor'], output_mime: 'video/mp4' };
    case 'extract_ingest':
      return {
        family,
        min: 1,
        max: 1,
        roles: ['document_intelligence'],
        output_mime: 'text/markdown',
      };
    default:
      return { family, min: 1, max: 1, roles: ['writer'], output_mime: 'text/markdown' };
  }
}

function documentOutputMime(brief: SessionBrief): string {
  const format = (
    brief.constraints.format ??
    (brief.deliverables.includes('docx')
      ? 'docx'
      : brief.deliverables.includes('xlsx')
        ? 'xlsx'
        : brief.deliverables.includes('pptx')
          ? 'pptx'
          : 'pdf')
  )
    .trim()
    .toLowerCase();
  if (format === 'docx') {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  if (format === 'xlsx') {
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  }
  if (format === 'pptx') {
    return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  }
  return 'application/pdf';
}

function hasDocumentFormat(brief: SessionBrief): boolean {
  const format = (brief.constraints.format ?? '').trim().toLowerCase();
  if (['pdf', 'docx', 'xlsx', 'pptx', 'md', 'markdown', 'document'].includes(format)) {
    return true;
  }
  if (brief.deliverables.some((d) => ['pdf', 'docx', 'markdown', 'md', 'xlsx', 'pptx'].includes(d))) {
    return true;
  }
  const d = (brief.deliverable ?? '').trim().toLowerCase();
  return ['pdf', 'docx', 'word', 'xlsx', 'pptx', 'markdown', 'md'].includes(d);
}

/**
 * Infer one of 7 families from goals + deliverable + MIME.
 * Ambiguous text+image (no document) → null (ask deliverable class).
 */
export function inferCapabilityFamily(
  brief: SessionBrief,
  assets: BriefAssetState = emptyAssetState(),
): CapabilityFamily | null {
  const g = brief.goals;

  const extractIntent =
    (g.transform && assets.ready_document && g.document && !g.image && !g.video) ||
    (assets.ready_document && g.transform && !g.image && !g.video && !looksLikeNewWrite(brief));
  if (extractIntent) return 'extract_ingest';

  if (g.document) return 'compose_document';
  if (g.transform && g.video) return 'transform_av';
  if (g.video) return 'generate_motion';
  if (g.transform && g.image && !g.document && !g.video) return 'transform_still';
  if (g.image && g.text && !g.document && !g.video) return null;
  if (g.image && !g.transform && !g.document && !g.video) return 'generate_still';
  if (g.text || g.research) return 'compose_text';
  return null;
}

function looksLikeNewWrite(brief: SessionBrief): boolean {
  const blob = [brief.deliverable, brief.content_topic, brief.style_media]
    .filter(Boolean)
    .join(' ');
  return /寫|写|撰|起草|draft|write|compose|新[一]?篇/i.test(blob);
}

/** Thin playbook: default ask order per family (skip filled). */
export function slotOrderForFamily(
  family: CapabilityFamily,
  brief: SessionBrief,
): PlannerBriefField[] {
  const research =
    brief.goals.research && !isCropConvertOnly(brief)
      ? (['research_kind'] as PlannerBriefField[])
      : [];
  switch (family) {
    case 'compose_document':
      return [...research, 'content_topic', 'deliverable', 'style_media', 'scale'];
    case 'compose_text':
      return [...research, 'content_topic', 'scale'];
    case 'generate_still':
      return ['content_topic', 'scale'];
    case 'transform_still':
      if (isCropConvertOnly(brief)) {
        return ['source_asset'];
      }
      return ['source_asset', 'content_topic', 'scale'];
    case 'generate_motion':
      return ['source_asset', 'content_topic'];
    case 'transform_av':
      return ['source_asset', 'content_topic'];
    case 'extract_ingest':
      return ['source_asset', 'deliverable'];
    default:
      return ['deliverable'];
  }
}

function slotIsFilled(
  slot: PlannerBriefField,
  brief: SessionBrief,
  assets: BriefAssetState,
  family: CapabilityFamily | null,
): boolean {
  if (slot === 'research_kind') return Boolean(brief.research_kind?.trim());
  if (slot === 'content_topic') {
    if (family === 'transform_still' && isCropConvertOnly(brief)) return true;
    if (family === 'transform_still' || family === 'transform_av') {
      return Boolean(brief.content_topic?.trim() || brief.style_media?.trim());
    }
    if (family === 'generate_motion') {
      return Boolean(brief.content_topic?.trim()) && !isFamilyPlaceholderTopic(brief.content_topic ?? '');
    }
    const topic = brief.content_topic?.trim() ?? '';
    return Boolean(topic) && !isFamilyPlaceholderTopic(topic);
  }
  if (slot === 'deliverable') {
    if (family === 'compose_document' || family === 'extract_ingest') {
      return hasDocumentFormat(brief);
    }
    return Boolean(brief.deliverable?.trim());
  }
  if (slot === 'style_media') {
    if (family === 'compose_document' && brief.goals.image) {
      return Boolean(brief.style_media?.trim()) && !isIllustrationFlagOnly(brief.style_media);
    }
    return Boolean(brief.style_media?.trim());
  }
  if (slot === 'scale') {
    if (family === 'transform_still' && isCropConvertOnly(brief)) return true;
    return Boolean(brief.scale?.trim());
  }
  if (slot === 'source_asset') {
    if (family === 'transform_still') return assets.ready_image;
    if (family === 'transform_av') return assets.ready_video;
    if (family === 'extract_ingest') return assets.ready_document;
    if (family === 'generate_motion') {
      return assets.ready_image;
    }
    return true;
  }
  if (slot === 'confirm') return brief.confirmed;
  return true;
}

export function missingBriefSlots(
  brief: SessionBrief,
  assets: BriefAssetState = emptyAssetState(),
): PlannerBriefField[] {
  if (brief.source_refused) return ['source_asset'];
  const family = inferCapabilityFamily(brief, assets);
  if (!family) return ['deliverable'];
  return slotOrderForFamily(family, brief).filter(
    (slot) => !slotIsFilled(slot, brief, assets, family),
  );
}

/** Slots full + attachments + not refused. Does not require user confirm or compile. */
export function isFamilyBriefComplete(
  brief: SessionBrief,
  assets: BriefAssetState = emptyAssetState(),
): boolean {
  if (brief.source_refused) return false;
  return missingBriefSlots(brief, assets).length === 0;
}

/**
 * ready_to_build = required slots ∧ compile ≠ gap ∧ compile ≠ free_draft
 * ∧ attachments ∧ explicit confirm.
 */
export function isReadyToBuild(
  brief: SessionBrief,
  assets: BriefAssetState = emptyAssetState(),
  compile?: SemanticSkeletonResult | null,
): boolean {
  if (!brief.confirmed) return false;
  if (!isFamilyBriefComplete(brief, assets)) return false;
  if (!compile) return false;
  if (compile.kind === 'capability_gap' || compile.kind === 'free_draft') return false;
  if (compile.kind !== 'skeleton') return false;

  const family = inferCapabilityFamily(brief, assets);
  const lockedDocument = Boolean(brief.goals.document || hasDocumentFormat(brief));
  if (lockedDocument && family === 'compose_text') return false;
  if (lockedDocument) {
    const hasAssembler = compile.plan.steps.some((step) =>
      ['pdf', 'docx', 'xlsx', 'pptx'].includes((step.expected_output ?? '').toLowerCase()),
    );
    if (!hasAssembler) return false;
  }
  return true;
}
