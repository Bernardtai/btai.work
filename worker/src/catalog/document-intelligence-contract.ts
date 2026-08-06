/**
 * Document Intelligence — Launch Standard contract.
 * Born-digital DOCX/PDF extract + structured report + source ledger.
 * NOT OCR (document_ocr not runtime_ready); NOT Knowledge Brief / QA Brief / Proposal.
 */
import { loadSeedCatalog } from './seed';

export const OFFICIAL_DOCUMENT_INTELLIGENCE_CREW_ID = 'official.document-intelligence';

export const DOCUMENT_INTELLIGENCE_CONTRACT = {
  id: OFFICIAL_DOCUMENT_INTELLIGENCE_CREW_ID,
  primary_output: 'markdown' as const,
  face_lock_guaranteed: false as const,
  honesty: {
    born_digital_extract_only: true,
    not_ocr: true,
    not_live_web_search: true,
    no_invented_missing_content: true,
  },
  steps: [
    {
      step_order: 1,
      worker_id: 'text_normalizer.utility.local',
      legacy_worker_id: 'document_ocr.standard',
      remap_note:
        'Born-digital DOCX/PDF local extract replaces OCR (document_ocr.junior.kimi-k2.6 not runtime_ready)',
      writes_mime: 'text/markdown; charset=utf-8',
      reads: ['user_document'],
      writes: ['source-assumption-ledger.md', 'intelligence-report.md'],
    },
  ],
  handoff: [] as Array<{ from_step: number; to_step: number; mime: string }>,
  safety_ip: [
    'MUST disclose: born-digital extract only; not OCR; not live web search.',
    'Do not invent missing paragraphs/tables; flag scan/OCR limits honestly.',
    'Flag sensitive-looking patterns for human review; do not claim redaction.',
    'No provider/model/prompt leak in consumer artifacts.',
    'Distinct from Proposal (create DOCX), QA Brief (write+QI), Knowledge Brief (topic synthesis).',
  ],
  blockers: [
    'OCR / scanned-page path deferred until document_ocr is runtime_ready.',
    'Senior analyst + writer LLM steps deferred — local extract is sufficient for MVP honesty.',
    'Publish requires Official Crew Launch Standard gates (ADR-0011).',
    'Emergency rollback: Catalog executable:false.',
  ],
};

export function assertDocumentIntelligenceRuntimeReady(): void {
  const seed = loadSeedCatalog();
  for (const step of DOCUMENT_INTELLIGENCE_CONTRACT.steps) {
    const worker = seed.workers.find((w) => w.id === step.worker_id);
    if (!worker) throw new Error(`missing worker ${step.worker_id}`);
    if (worker.runtime_ready !== true) {
      throw new Error(`${step.worker_id} not runtime_ready`);
    }
    if (worker.executable !== true) {
      throw new Error(`${step.worker_id} not executable`);
    }
  }
  const crew = seed.crews.find((c) => c.id === OFFICIAL_DOCUMENT_INTELLIGENCE_CREW_ID);
  if (!crew) throw new Error('document-intelligence crew missing from catalog');
}

export function assertDocumentIntelligenceNotPublishedYet(): void {
  const seed = loadSeedCatalog();
  const crew = seed.crews.find((c) => c.id === OFFICIAL_DOCUMENT_INTELLIGENCE_CREW_ID);
  if (!crew) throw new Error('document-intelligence crew missing from catalog');
  if (crew.executable === true) {
    throw new Error('document-intelligence unexpectedly executable before publish gate');
  }
}

export function assertDocumentIntelligencePublished(): void {
  const seed = loadSeedCatalog();
  const crew = seed.crews.find((c) => c.id === OFFICIAL_DOCUMENT_INTELLIGENCE_CREW_ID);
  if (!crew) throw new Error('document-intelligence crew missing from catalog');
  if (crew.executable !== true) {
    throw new Error('document-intelligence not executable after publish gate');
  }
}
