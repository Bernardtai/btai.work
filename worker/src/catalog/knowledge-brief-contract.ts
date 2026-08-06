/**
 * Honest Knowledge Brief — Launch Standard contract.
 * NOT live web search: no browsing/retrieval tool is attached.
 * Markets executable only after full Official Crew Launch Standard gates.
 */
import { loadSeedCatalog } from './seed';

export const OFFICIAL_KNOWLEDGE_BRIEF_CREW_ID = 'official.research-brief';

export const KNOWLEDGE_BRIEF_CONTRACT = {
  id: OFFICIAL_KNOWLEDGE_BRIEF_CREW_ID,
  primary_output: 'markdown' as const,
  face_lock_guaranteed: false as const,
  /** Product honesty — must appear in copy + sample artifacts. */
  honesty: {
    not_live_web_search: true,
    may_be_outdated: true,
    no_live_citation_guarantee: true,
    citations_only_to_user_input: true,
  },
  steps: [
    {
      step_order: 1,
      worker_id: 'researcher.junior.deepseek-v4-flash',
      writes_mime: 'text/markdown; charset=utf-8',
      reads: ['user_input'],
      writes: ['source-assumption-ledger.md'],
    },
    {
      step_order: 2,
      worker_id: 'writer.mid.gemini-3.5-flash-lite',
      writes_mime: 'text/markdown; charset=utf-8',
      reads: ['user_input', 'source-assumption-ledger.md'],
      writes: ['brief.md'],
    },
  ],
  handoff: [
    { from_step: 1, to_step: 2, mime: 'text/markdown; charset=utf-8' },
  ],
  safety_ip: [
    'MUST disclose: not live web search; based on user-provided materials and/or built-in model knowledge (may be outdated).',
    'No fake web citations, URLs, verification timestamps, or “cited research” claims.',
    'Citations may only point to locations in the user-provided input text.',
    'No provider/model/prompt leak; no fake metrics.',
  ],
  blockers: [
    'Publish requires Official Crew Launch Standard gates (ADR-0011).',
    'No web-search/retrieval tool is runtime_ready — Markets copy must forbid live search claims.',
    'createQuote rejects executable:false; ephemeral flip only in sample/test DB.',
    'Emergency rollback: Catalog executable:false.',
  ],
};

/** Assert no web-search tool worker is required / claimed for this crew. */
export function assertNoWebSearchToolBinding(): void {
  const seed = loadSeedCatalog();
  for (const step of KNOWLEDGE_BRIEF_CONTRACT.steps) {
    const worker = seed.workers.find((w) => w.id === step.worker_id);
    if (!worker) throw new Error(`missing worker ${step.worker_id}`);
    const modality = String(worker.modality ?? '');
    const route = String(worker.model_route ?? '');
    if (/web.?search|browsing|retrieval/i.test(`${modality} ${route} ${step.worker_id}`)) {
      throw new Error(`unexpected search-like binding on ${step.worker_id}`);
    }
  }
}

export function assertKnowledgeBriefRuntimeReady(): void {
  assertNoWebSearchToolBinding();
  const seed = loadSeedCatalog();
  for (const step of KNOWLEDGE_BRIEF_CONTRACT.steps) {
    const worker = seed.workers.find((w) => w.id === step.worker_id);
    if (!worker) throw new Error(`missing worker ${step.worker_id}`);
    if (worker.runtime_ready !== true) {
      throw new Error(`${step.worker_id} not runtime_ready`);
    }
    if (worker.executable !== true) {
      throw new Error(`${step.worker_id} not executable`);
    }
  }
  const crew = seed.crews.find((c) => c.id === OFFICIAL_KNOWLEDGE_BRIEF_CREW_ID);
  if (!crew) throw new Error('knowledge-brief crew missing from catalog');
}

export function assertKnowledgeBriefNotPublishedYet(): void {
  const seed = loadSeedCatalog();
  const crew = seed.crews.find((c) => c.id === OFFICIAL_KNOWLEDGE_BRIEF_CREW_ID);
  if (!crew) throw new Error('knowledge-brief crew missing from catalog');
  if (crew.executable === true) {
    throw new Error('knowledge-brief unexpectedly executable before publish gate');
  }
}

export function assertKnowledgeBriefPublished(): void {
  const seed = loadSeedCatalog();
  const crew = seed.crews.find((c) => c.id === OFFICIAL_KNOWLEDGE_BRIEF_CREW_ID);
  if (!crew) throw new Error('knowledge-brief crew missing from catalog');
  if (crew.executable !== true) {
    throw new Error('knowledge-brief not executable after publish gate');
  }
}
