/**
 * Structured Illustrated PDF Studio — Launch Standard contract (PDF-primary).
 * Distinct from Editable Proposal (`official.structured-pdf-studio`, DOCX-primary).
 * Markets `executable:true` only after full Official Crew Launch Standard gates.
 */
import { loadSeedCatalog } from './seed';

export const OFFICIAL_ILLUSTRATED_PDF_CREW_ID = 'official.structured-illustrated-pdf';

/** Locked illustration cap — 4 sheet crops billed as 1 image. Quality sample N=5 is sequential T2I only. */
export const ILLUSTRATED_PDF_IMAGE_CAP = 4;

export const ILLUSTRATED_PDF_CONTRACT = {
  id: OFFICIAL_ILLUSTRATED_PDF_CREW_ID,
  primary_output: 'pdf' as const,
  face_lock_guaranteed: false as const,
  image_cap: ILLUSTRATED_PDF_IMAGE_CAP,
  assembler: {
    output_format: 'pdf' as const,
    embed_images: true as const,
  },
  steps: [
    {
      step_order: 1,
      worker_id: 'writer.mid.glm-4.7-flash',
      writes_mime: 'text/markdown; charset=utf-8',
      reads: ['user_input'],
      writes: ['outline.md'],
    },
    {
      step_order: 2,
      worker_id: 'doc_image_assistant.junior.flux-1-schnell-sheet',
      writes_mime: 'image/png',
      reads: ['outline.md'],
      writes: ['illus-1.png', 'illus-2.png', 'illus-3.png', 'illus-4.png'],
    },
    {
      step_order: 3,
      worker_id: 'document_assembler.utility.local',
      writes_mime: 'application/pdf',
      reads: ['outline.md', 'illus-1.png', 'illus-2.png', 'illus-3.png', 'illus-4.png'],
      writes: ['output.pdf'],
    },
  ],
  handoff: [
    { from_step: 1, to_step: 2, mime: 'text/markdown; charset=utf-8' },
    { from_step: 1, to_step: 3, mime: 'text/markdown; charset=utf-8' },
    { from_step: 2, to_step: 3, mime: 'image/png' },
  ],
  safety_ip: [
    'User-owned or fictional briefs only (no third-party trademark / celebrity likeness).',
    'PDF is shareable finalize — never claim editable source (use Proposal DOCX crew for that).',
    'Illustrations embed as PDF XObjects (not broken external links).',
    'Default 4 illustrations come from one 1024² sheet cropped to ~512² — billed as 1 image, not 4× Seedream.',
    'No fake metrics, ratings, or popularity claims in body copy.',
  ],
  blockers: [
    'Publish requires Official Crew Launch Standard gates (ADR-0011).',
    'createQuote rejects executable:false; ephemeral flip only in sample/test DB.',
    'Must use document_assembler with output_format=pdf + embed_images=true — not DOCX-only path.',
    'Emergency rollback: Catalog executable:false.',
  ],
};

export function assertIllustratedPdfRuntimeReady(): void {
  const seed = loadSeedCatalog();
  for (const step of ILLUSTRATED_PDF_CONTRACT.steps) {
    const worker = seed.workers.find((w) => w.id === step.worker_id);
    if (!worker) throw new Error(`missing worker ${step.worker_id}`);
    if (worker.runtime_ready !== true) {
      throw new Error(`${step.worker_id} not runtime_ready`);
    }
    if (worker.executable !== true) {
      throw new Error(`${step.worker_id} not executable`);
    }
    if (worker.status === 'draft' || worker.status === 'disabled' || worker.enabled === false) {
      throw new Error(`${step.worker_id} not active/published`);
    }
  }
  const crew = seed.crews.find((c) => c.id === OFFICIAL_ILLUSTRATED_PDF_CREW_ID);
  if (!crew) throw new Error('illustrated-pdf crew missing from catalog');
  const assembler = crew as {
    assembler_config?: { output_format?: string; embed_images?: boolean };
  };
  if (assembler.assembler_config?.output_format !== 'pdf') {
    throw new Error('illustrated-pdf assembler_config.output_format must be pdf');
  }
  if (assembler.assembler_config?.embed_images !== true) {
    throw new Error('illustrated-pdf assembler_config.embed_images must be true');
  }
}

export function assertIllustratedPdfNotPublishedYet(): void {
  const seed = loadSeedCatalog();
  const crew = seed.crews.find((c) => c.id === OFFICIAL_ILLUSTRATED_PDF_CREW_ID);
  if (!crew) throw new Error('illustrated-pdf crew missing from catalog');
  if (crew.executable === true) {
    throw new Error('illustrated-pdf unexpectedly executable before publish gate');
  }
}

export function assertIllustratedPdfPublished(): void {
  const seed = loadSeedCatalog();
  const crew = seed.crews.find((c) => c.id === OFFICIAL_ILLUSTRATED_PDF_CREW_ID);
  if (!crew) throw new Error('illustrated-pdf crew missing from catalog');
  if (crew.executable !== true) {
    throw new Error('illustrated-pdf not executable after publish gate');
  }
}
