/**
 * QA-Polished Brief Pack — Launch Standard contract.
 * Writer draft → Quality Inspector checklist (separate observable review) → DOCX assemble.
 * QI is validation-only — never silently re-author the brief as the same LLM output.
 */
import { loadSeedCatalog } from './seed';

export const OFFICIAL_QA_BRIEF_CREW_ID = 'official.qa-polished-brief-pack';

export const QA_BRIEF_CONTRACT = {
  id: OFFICIAL_QA_BRIEF_CREW_ID,
  primary_output: 'docx' as const,
  face_lock_guaranteed: false as const,
  reference_outputs: ['markdown'] as const,
  steps: [
    {
      step_order: 1,
      worker_id: 'writer.mid.gemini-3.5-flash-lite',
      writes_mime: 'text/markdown; charset=utf-8',
      reads: ['user_input'],
      writes: ['draft-brief.md'],
    },
    {
      step_order: 2,
      worker_id: 'quality_inspector.junior.deepseek-v4-flash',
      writes_mime: 'text/markdown; charset=utf-8',
      reads: ['draft-brief.md'],
      writes: ['qa-checklist.md'],
    },
    {
      step_order: 3,
      worker_id: 'document_assembler.utility.local',
      writes_mime:
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      reads: ['draft-brief.md', 'qa-checklist.md'],
      writes: ['brief.docx'],
    },
  ],
  handoff: [
    { from_step: 1, to_step: 2, mime: 'text/markdown; charset=utf-8' },
    { from_step: 1, to_step: 3, mime: 'text/markdown; charset=utf-8' },
    { from_step: 2, to_step: 3, mime: 'text/markdown; charset=utf-8' },
  ],
  safety_ip: [
    'User-owned or fictional briefs only.',
    'QI must not invent sources or claim live web search.',
    'No provider/model/prompt leak in consumer artifacts.',
    'Separate Facts vs Assumptions; flag contradictions and gaps.',
  ],
  blockers: [
    'Publish requires Official Crew Launch Standard gates (ADR-0011).',
    'createQuote rejects executable:false; ephemeral flip only in sample/test DB.',
    'QI step must emit a distinct qa-checklist.md — not a relabeled writer blob.',
    'Emergency rollback: Catalog executable:false.',
  ],
};

export function assertQaBriefRuntimeReady(): void {
  const seed = loadSeedCatalog();
  for (const step of QA_BRIEF_CONTRACT.steps) {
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
  const crew = seed.crews.find((c) => c.id === OFFICIAL_QA_BRIEF_CREW_ID);
  if (!crew) throw new Error('qa-brief crew missing from catalog');
}

export function assertQaBriefNotPublishedYet(): void {
  const seed = loadSeedCatalog();
  const crew = seed.crews.find((c) => c.id === OFFICIAL_QA_BRIEF_CREW_ID);
  if (!crew) throw new Error('qa-brief crew missing from catalog');
  if (crew.executable === true) {
    throw new Error('qa-brief unexpectedly executable before publish gate');
  }
}

export function assertQaBriefPublished(): void {
  const seed = loadSeedCatalog();
  const crew = seed.crews.find((c) => c.id === OFFICIAL_QA_BRIEF_CREW_ID);
  if (!crew) throw new Error('qa-brief crew missing from catalog');
  if (crew.executable !== true) {
    throw new Error('qa-brief not executable after publish gate');
  }
}
