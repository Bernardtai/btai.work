/**
 * Official Markets Crew contracts (run-only, consumer-safe).
 * Used by catalog tests and Markets helpers.
 */

export const OFFICIAL_SNOW_CREW_ID = 'official.snow-scene-short';
/** Compatible ID — product evolved from Structured PDF Studio to editable DOCX primary. */
export const OFFICIAL_PROPOSAL_CREW_ID = 'official.structured-pdf-studio';
export const OFFICIAL_IDEA_TO_VIDEO_CREW_ID = 'official.idea-to-video-concept';
export const OFFICIAL_SOCIAL_POST_CREW_ID = 'official.social-post-pack';
export const OFFICIAL_QA_BRIEF_CREW_ID = 'official.qa-polished-brief-pack';
export const OFFICIAL_BRAND_VISUAL_CREW_ID = 'official.brand-visual-draft';
export const OFFICIAL_PHOTO_RESTYLE_CREW_ID = 'official.photo-restyle-size-pack';
export const OFFICIAL_WALLPAPER_OUTPAINT_CREW_ID = 'official.mobile-wallpaper-outpaint';
export const OFFICIAL_ILLUSTRATED_PDF_CREW_ID = 'official.structured-illustrated-pdf';
export const OFFICIAL_KNOWLEDGE_BRIEF_CREW_ID = 'official.research-brief';
export const OFFICIAL_DOCUMENT_INTELLIGENCE_CREW_ID = 'official.document-intelligence';
export const OFFICIAL_SHORT_VIDEO_MUX_CREW_ID = 'official.short-video-mux';

/** Markets-executable official crews only (Launch Standard PASS; no scaffold grandfather). */
export const OFFICIAL_MARKETS_CREW_IDS = [
  OFFICIAL_PROPOSAL_CREW_ID,
  OFFICIAL_IDEA_TO_VIDEO_CREW_ID,
  OFFICIAL_SOCIAL_POST_CREW_ID,
  OFFICIAL_QA_BRIEF_CREW_ID,
  OFFICIAL_BRAND_VISUAL_CREW_ID,
  OFFICIAL_PHOTO_RESTYLE_CREW_ID,
  OFFICIAL_WALLPAPER_OUTPAINT_CREW_ID,
  OFFICIAL_ILLUSTRATED_PDF_CREW_ID,
  OFFICIAL_KNOWLEDGE_BRIEF_CREW_ID,
  OFFICIAL_DOCUMENT_INTELLIGENCE_CREW_ID,
  OFFICIAL_SHORT_VIDEO_MUX_CREW_ID,
  OFFICIAL_SNOW_CREW_ID,
] as const;

export type OfficialMarketsCrewId = (typeof OFFICIAL_MARKETS_CREW_IDS)[number];

export type ArtifactHandoffEdge = {
  from_step: number;
  to_step: number;
  mime: string;
};

export type OfficialCrewContract = {
  id: OfficialMarketsCrewId;
  /** Keep legacy SQL / Quote / Task ID stable when product name changes. */
  compatible_ids: string[];
  primary_output: 'video_mp4' | 'docx' | 'image_set' | 'pdf' | 'markdown';
  /** Secondary reference/preview artifacts (not the editable primary). */
  reference_outputs?: Array<'pdf' | 'image_png' | 'markdown'>;
  /** Product may claim preservation effort, never face-lock guarantee. */
  face_lock_guaranteed: false;
  steps: Array<{
    step_order: number;
    worker_id: string;
    writes_mime: string;
  }>;
  handoff: ArtifactHandoffEdge[];
  /** Honest runtime notes for QA / Markets copy. */
  blockers: string[];
};

export const OFFICIAL_CREW_CONTRACTS: Record<OfficialMarketsCrewId, OfficialCrewContract> = {
  [OFFICIAL_PROPOSAL_CREW_ID]: {
    id: OFFICIAL_PROPOSAL_CREW_ID,
    compatible_ids: [OFFICIAL_PROPOSAL_CREW_ID],
    primary_output: 'docx',
    /** PDF reference is product intent; Task path currently emits DOCX primary only. */
    reference_outputs: ['pdf'],
    face_lock_guaranteed: false,
    steps: [
      {
        step_order: 1,
        worker_id: 'writer.mid.glm-4.7-flash',
        writes_mime: 'text/markdown; charset=utf-8',
      },
      {
        step_order: 2,
        worker_id: 'graphic_designer.junior.seedream-5.0-lite',
        writes_mime: 'image/png',
      },
      {
        step_order: 3,
        worker_id: 'document_assembler.utility.local',
        writes_mime:
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      },
    ],
    handoff: [
      { from_step: 1, to_step: 3, mime: 'text/markdown; charset=utf-8' },
      { from_step: 2, to_step: 3, mime: 'image/png' },
    ],
    blockers: [
      'Primary artifact is editable DOCX. PDF reference/preview is not yet emitted by the official Task path — do not claim dual DOCX+PDF download.',
      'Native OOXML tables (w:tbl) not implemented — do not claim spreadsheet-style proposal tables.',
    ],
  },
  [OFFICIAL_IDEA_TO_VIDEO_CREW_ID]: {
    id: OFFICIAL_IDEA_TO_VIDEO_CREW_ID,
    compatible_ids: [OFFICIAL_IDEA_TO_VIDEO_CREW_ID],
    primary_output: 'video_mp4',
    reference_outputs: ['markdown', 'image_png'],
    face_lock_guaranteed: false,
    steps: [
      {
        step_order: 1,
        worker_id: 'researcher.junior.glm-4.7-flash',
        writes_mime: 'text/markdown; charset=utf-8',
      },
      {
        step_order: 2,
        worker_id: 'writer.mid.glm-4.7-flash',
        writes_mime: 'text/markdown; charset=utf-8',
      },
      {
        step_order: 3,
        worker_id: 'graphic_designer.junior.seedream-5.0-lite',
        writes_mime: 'image/png',
      },
      {
        step_order: 4,
        worker_id: 'animator.mid.seedance-2.0-fast',
        writes_mime: 'video/mp4',
      },
    ],
    handoff: [
      { from_step: 1, to_step: 2, mime: 'text/markdown; charset=utf-8' },
      { from_step: 2, to_step: 3, mime: 'text/markdown; charset=utf-8' },
      { from_step: 3, to_step: 4, mime: 'image/png' },
    ],
    blockers: [
      'Single-shot ~5s concept clip only — not multi-shot, narration, or long-form.',
      'I2V from generated style-frame (not pure T2V). Live sample generation requires paid provider approval.',
    ],
  },
  [OFFICIAL_SOCIAL_POST_CREW_ID]: {
    id: OFFICIAL_SOCIAL_POST_CREW_ID,
    compatible_ids: [OFFICIAL_SOCIAL_POST_CREW_ID],
    primary_output: 'image_set',
    reference_outputs: ['markdown'],
    face_lock_guaranteed: false,
    steps: [
      {
        step_order: 1,
        worker_id: 'writer.mid.glm-4.7-flash',
        writes_mime: 'text/markdown; charset=utf-8',
      },
      {
        step_order: 2,
        worker_id: 'graphic_designer.junior.seedream-5.0-lite',
        writes_mime: 'image/png',
      },
    ],
    handoff: [
      { from_step: 1, to_step: 2, mime: 'text/markdown; charset=utf-8' },
    ],
    blockers: [
      'Pack is ≤3 square images + captions.md — not a scheduler or auto-poster.',
      'Fictional brand briefs only; no trademark/celebrity claims; no fake engagement metrics.',
      'Emergency rollback: Catalog executable:false (ADR-0011).',
    ],
  },
  [OFFICIAL_QA_BRIEF_CREW_ID]: {
    id: OFFICIAL_QA_BRIEF_CREW_ID,
    compatible_ids: [OFFICIAL_QA_BRIEF_CREW_ID],
    primary_output: 'docx',
    reference_outputs: ['markdown'],
    face_lock_guaranteed: false,
    steps: [
      {
        step_order: 1,
        worker_id: 'writer.mid.glm-4.7-flash',
        writes_mime: 'text/markdown; charset=utf-8',
      },
      {
        step_order: 2,
        worker_id: 'quality_inspector.junior.glm-4.7-flash',
        writes_mime: 'text/markdown; charset=utf-8',
      },
      {
        step_order: 3,
        worker_id: 'document_assembler.utility.local',
        writes_mime:
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      },
    ],
    handoff: [
      { from_step: 1, to_step: 2, mime: 'text/markdown; charset=utf-8' },
      { from_step: 1, to_step: 3, mime: 'text/markdown; charset=utf-8' },
      { from_step: 2, to_step: 3, mime: 'text/markdown; charset=utf-8' },
    ],
    blockers: [
      'QI emits a distinct qa-checklist.md — not a silent rewrite of the writer draft.',
      'Does not claim live web search; Facts vs Assumptions must stay separated.',
      'Emergency rollback: Catalog executable:false (ADR-0011).',
    ],
  },
  [OFFICIAL_BRAND_VISUAL_CREW_ID]: {
    id: OFFICIAL_BRAND_VISUAL_CREW_ID,
    compatible_ids: [OFFICIAL_BRAND_VISUAL_CREW_ID],
    primary_output: 'image_set',
    reference_outputs: ['markdown'],
    face_lock_guaranteed: false,
    steps: [
      {
        step_order: 1,
        worker_id: 'writer.mid.glm-4.7-flash',
        writes_mime: 'text/markdown; charset=utf-8',
      },
      {
        step_order: 2,
        worker_id: 'graphic_designer.junior.seedream-5.0-lite',
        writes_mime: 'image/png',
      },
      {
        step_order: 3,
        worker_id: 'image_converter.utility.local',
        writes_mime: 'image/png',
      },
    ],
    handoff: [
      { from_step: 1, to_step: 2, mime: 'text/markdown; charset=utf-8' },
      { from_step: 2, to_step: 3, mime: 'image/png' },
    ],
    blockers: [
      'Draft/concept only — never trademark clearance or finished VI system.',
      'One key visual + size crops — not a full brand book or logo lockup.',
      'Emergency rollback: Catalog executable:false (ADR-0011).',
    ],
  },
  [OFFICIAL_PHOTO_RESTYLE_CREW_ID]: {
    id: OFFICIAL_PHOTO_RESTYLE_CREW_ID,
    compatible_ids: [OFFICIAL_PHOTO_RESTYLE_CREW_ID],
    primary_output: 'image_set',
    face_lock_guaranteed: false,
    steps: [
      {
        step_order: 1,
        worker_id: 'image_editor.mid.riverflow-2.0-fast',
        writes_mime: 'image/png',
      },
      {
        step_order: 2,
        worker_id: 'image_converter.utility.local',
        writes_mime: 'image/png',
      },
    ],
    handoff: [{ from_step: 1, to_step: 2, mime: 'image/png' }],
    blockers: [
      'No face-lock / identity guarantee — restyle may alter likeness.',
      'Size pack uses cover crop after uniform-border trim — not stretch.',
      'Emergency rollback: Catalog executable:false (ADR-0011).',
    ],
  },
  [OFFICIAL_WALLPAPER_OUTPAINT_CREW_ID]: {
    id: OFFICIAL_WALLPAPER_OUTPAINT_CREW_ID,
    compatible_ids: [OFFICIAL_WALLPAPER_OUTPAINT_CREW_ID],
    primary_output: 'image_set',
    face_lock_guaranteed: false,
    steps: [
      {
        step_order: 1,
        worker_id: 'graphic_designer.junior.seedream-5.0-lite',
        writes_mime: 'image/png',
      },
      {
        step_order: 2,
        worker_id: 'image_extender.utility.runware',
        writes_mime: 'image/png',
      },
      {
        step_order: 3,
        worker_id: 'image_converter.utility.local',
        writes_mime: 'image/png',
      },
    ],
    handoff: [
      { from_step: 1, to_step: 2, mime: 'image/png' },
      { from_step: 2, to_step: 3, mime: 'image/png' },
    ],
    blockers: [
      'Outpaint is generative canvas extend (FLUX) — never stretch pretending to outpaint.',
      'Seedream T2I uses band-valid size then local downscale before outpaint.',
      'Emergency rollback: Catalog executable:false (ADR-0011).',
    ],
  },
  [OFFICIAL_ILLUSTRATED_PDF_CREW_ID]: {
    id: OFFICIAL_ILLUSTRATED_PDF_CREW_ID,
    compatible_ids: [OFFICIAL_ILLUSTRATED_PDF_CREW_ID],
    primary_output: 'pdf',
    face_lock_guaranteed: false,
    steps: [
      {
        step_order: 1,
        worker_id: 'writer.mid.glm-4.7-flash',
        writes_mime: 'text/markdown; charset=utf-8',
      },
      {
        step_order: 2,
        worker_id: 'doc_image_assistant.junior.flux-1-schnell-sheet',
        writes_mime: 'image/png',
      },
      {
        step_order: 3,
        worker_id: 'document_assembler.utility.local',
        writes_mime: 'application/pdf',
      },
    ],
    handoff: [
      { from_step: 1, to_step: 2, mime: 'text/markdown; charset=utf-8' },
      { from_step: 1, to_step: 3, mime: 'text/markdown; charset=utf-8' },
      { from_step: 2, to_step: 3, mime: 'image/png' },
    ],
    blockers: [
      'PDF finalize is not editable Word — use structured-pdf-studio for DOCX.',
      'Illustrations must embed as XObjects; word-wrap paginated body required.',
      'Four default illustrations are ~512² crops from one 1024² sheet (1 billed image).',
      'Emergency rollback: Catalog executable:false (ADR-0011).',
    ],
  },
  [OFFICIAL_KNOWLEDGE_BRIEF_CREW_ID]: {
    id: OFFICIAL_KNOWLEDGE_BRIEF_CREW_ID,
    compatible_ids: [OFFICIAL_KNOWLEDGE_BRIEF_CREW_ID],
    primary_output: 'markdown',
    face_lock_guaranteed: false,
    steps: [
      {
        step_order: 1,
        worker_id: 'researcher.junior.glm-4.7-flash',
        writes_mime: 'text/markdown; charset=utf-8',
      },
      {
        step_order: 2,
        worker_id: 'writer.mid.glm-4.7-flash',
        writes_mime: 'text/markdown; charset=utf-8',
      },
    ],
    handoff: [
      { from_step: 1, to_step: 2, mime: 'text/markdown; charset=utf-8' },
    ],
    blockers: [
      'NOT live web search — text inference on provided materials only; no browsing tool.',
      'Must disclose may-be-outdated; no fake URLs/citations; claims map to input or inference/assumption/unknown.',
      'Emergency rollback: Catalog executable:false (ADR-0011).',
    ],
  },
  [OFFICIAL_DOCUMENT_INTELLIGENCE_CREW_ID]: {
    id: OFFICIAL_DOCUMENT_INTELLIGENCE_CREW_ID,
    compatible_ids: [OFFICIAL_DOCUMENT_INTELLIGENCE_CREW_ID],
    primary_output: 'markdown',
    face_lock_guaranteed: false,
    steps: [
      {
        step_order: 1,
        worker_id: 'text_normalizer.utility.local',
        writes_mime: 'text/markdown; charset=utf-8',
      },
    ],
    handoff: [],
    blockers: [
      'Born-digital DOCX/PDF extract only — not OCR of scans (OCR worker not runtime_ready).',
      'Not Proposal drafting, QA Brief polish, or Knowledge Brief topic synthesis.',
      'Emergency rollback: Catalog executable:false (ADR-0011).',
    ],
  },
  [OFFICIAL_SHORT_VIDEO_MUX_CREW_ID]: {
    id: OFFICIAL_SHORT_VIDEO_MUX_CREW_ID,
    compatible_ids: [OFFICIAL_SHORT_VIDEO_MUX_CREW_ID],
    primary_output: 'video_mp4',
    face_lock_guaranteed: false,
    steps: [
      {
        step_order: 1,
        worker_id: 'video_processor.utility.local',
        writes_mime: 'video/mp4',
      },
    ],
    handoff: [],
    blockers: [
      'Mux-only — does not generate footage (not Idea-to-Video).',
      'Requires video_processor runtime (HTTP ffmpeg or Container); BGM claim only with verified audio track.',
      'Emergency rollback: Catalog executable:false (ADR-0011).',
    ],
  },
  [OFFICIAL_SNOW_CREW_ID]: {
    id: OFFICIAL_SNOW_CREW_ID,
    compatible_ids: [OFFICIAL_SNOW_CREW_ID],
    primary_output: 'video_mp4',
    face_lock_guaranteed: false,
    steps: [
      {
        step_order: 1,
        worker_id: 'animator.mid.seedance-2.0-fast',
        writes_mime: 'video/mp4',
      },
    ],
    handoff: [],
    blockers: [
      'Photo→~5s 480p I2V with optional BGM mux; not face-lock / biometrics.',
      'Prefer rights-clear landscape sources; likeness photos may hit provider moderation.',
      'If video_processor unbound, sample may be silent (mux_deferred) — UI must disclose.',
      'Emergency rollback: Catalog executable:false (ADR-0011).',
    ],
  },
};

export function assertHandoffChain(contract: OfficialCrewContract): void {
  for (const edge of contract.handoff) {
    const from = contract.steps.find((s) => s.step_order === edge.from_step);
    const to = contract.steps.find((s) => s.step_order === edge.to_step);
    if (!from || !to) {
      throw new Error(`Invalid handoff edge on ${contract.id}`);
    }
    if (from.writes_mime !== edge.mime) {
      throw new Error(
        `Handoff mime mismatch on ${contract.id}: step ${edge.from_step} writes ${from.writes_mime}, edge expects ${edge.mime}`,
      );
    }
  }
}
