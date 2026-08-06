/**
 * New official Crew scaffold — executable:false; strict slug; path sandbox.
 */

import { join, normalize, resolve } from 'node:path';
import type { OfficialCrewDefinition, CrewInputMode } from './types';
import { loadOfficialCrewInputModesDoc } from './input-mode';

export type ScaffoldRequest = {
  id: string;
  outcome: string;
  primary_output: OfficialCrewDefinition['primary_output'] | string;
  primary_mime: string;
  input_purpose?: CrewInputMode['purpose'];
  worker_ids: string[];
};

export type ScaffoldResult = {
  definition: OfficialCrewDefinition;
  checklist: string[];
  files: Array<{ path: string; kind: 'contract_stub' | 'test_stub' | 'manifest_stub' }>;
  rollback: string;
  dry_run_paths: string[];
};

/** official.<slug> where slug is [a-z0-9]+(?:-[a-z0-9]+)* */
export const OFFICIAL_CREW_ID_RE = /^official\.[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function assertSafeOfficialCrewId(id: string): string {
  if (/%[0-9a-fA-F]{2}/.test(id)) {
    throw new Error('invalid official crew id: percent-encoding forbidden');
  }
  if (id.includes('/') || id.includes('\\') || id.includes('..')) {
    throw new Error('invalid official crew id: path separators / traversal forbidden');
  }
  if (!OFFICIAL_CREW_ID_RE.test(id)) {
    throw new Error(
      'invalid official crew id: must match official.<slug> with lowercase kebab slug only',
    );
  }
  return id;
}

const CHECKLIST = [
  '1. Contract: steps + MIME handoffs + honesty blockers',
  '2. Capability health preflight (adapters) — not static runtime_ready alone',
  '3. Quote ceiling computable; createQuote rejects until executable',
  '4. Mock E2E (MOCK_AI_PROVIDERS) non-placeholder artifacts',
  '5. Sample provenance + artifact envelope hashes',
  '6. Semantic quality gates (beyond magic bytes)',
  '7. Exact preview lineage (forbid html_marketing_restyle as screenshot)',
  '8. Independent review evidence (avg≥4, no 1s)',
  '9. Catalog draft→publish; Markets projection safe fields only',
  '10. Emergency rollback: executable:false',
  '11. Assistant eval case (deterministic) before claiming tool selection works',
  '12. Incident: any live fail → red fixture before adapter/contract fix',
] as const;

function modeFromPurpose(purpose: CrewInputMode['purpose']): CrewInputMode {
  const doc = loadOfficialCrewInputModesDoc();
  const mode = doc.modes[purpose];
  if (!mode) {
    throw new Error(`unknown input purpose ${purpose}`);
  }
  return mode;
}

export function scaffoldOfficialCrew(req: ScaffoldRequest): ScaffoldResult {
  assertSafeOfficialCrewId(req.id);
  if (req.worker_ids.length === 0) {
    throw new Error('scaffold requires at least one worker_id');
  }

  const input_mode = req.input_purpose
    ? modeFromPurpose(req.input_purpose)
    : modeFromPurpose('text_brief');

  const steps = req.worker_ids.map((worker_id, i) => ({
    step_order: i + 1,
    worker_id,
    writes_mime: i === req.worker_ids.length - 1 ? req.primary_mime : 'text/markdown; charset=utf-8',
  }));

  const definition: OfficialCrewDefinition = {
    id: req.id,
    target_outcome: req.outcome,
    input_mode,
    primary_output: req.primary_output,
    primary_mime: req.primary_mime,
    steps,
    capability_requirements: steps.map((s) => ({
      worker_id: s.worker_id,
      dependency: 'hard' as const,
      adapter_id: 'adapter.worker.runtime_ready',
    })),
    provider_constraints: [],
    quote_ceiling: { ceiling_credits: null, note: 'unset until Quote helper lands' },
    semantic_quality: {
      require_magic_bytes: true,
      require_semantic_gates: true,
      min_blind_avg: 4,
      forbid_unsupported_claims: [],
    },
    preview_policy: {
      allowed_renderers: [
        'docx_page_raster',
        'pdf_page_raster',
        'video_frame_extract',
        'image_thumbnail',
        'honest_text_extract',
      ],
      forbid_marketing_restyle_as_screenshot: true,
      require_source_sha_match: true,
    },
    safety_ip: { face_lock_guaranteed: false, notes: ['scaffold — fill IP notes'] },
    marketing_honesty: ['executable:false until Launch Standard PASS'],
    rollback: { action: 'set executable:false via Catalog draft→publish' },
    executable: false,
    blockers: [
      'Scaffold only — not Markets-publishable',
      'Must pass lifecycle checker before executable:true',
    ],
  };

  const slug = req.id.slice('official.'.length);
  const files = [
    {
      path: `worker/src/catalog/${slug}-contract.ts`,
      kind: 'contract_stub' as const,
    },
    {
      path: `worker/src/catalog/${slug}-contract.test.ts`,
      kind: 'test_stub' as const,
    },
    {
      path: `design/official-crews/${slug}/manifest.json`,
      kind: 'manifest_stub' as const,
    },
  ];

  return {
    definition,
    checklist: [...CHECKLIST],
    files,
    rollback: definition.rollback.action,
    dry_run_paths: files.map((f) => f.path),
  };
}

export function resolveScaffoldPaths(
  result: ScaffoldResult,
  root: string,
): { absolute_paths: string[]; relative_paths: string[] } {
  const rootResolved = resolve(root);
  const absolute_paths: string[] = [];
  for (const f of result.files) {
    const norm = normalize(f.path).replace(/\\/g, '/');
    if (norm.includes('..') || norm.startsWith('/') || /^[a-zA-Z]:/.test(norm)) {
      throw new Error(`scaffold path escaped sandbox: ${f.path}`);
    }
    if (
      !norm.startsWith('worker/src/catalog/') &&
      !norm.startsWith('design/official-crews/')
    ) {
      throw new Error(`scaffold path outside allowed roots: ${f.path}`);
    }
    const abs = resolve(rootResolved, norm);
    if (!abs.startsWith(rootResolved + '/') && abs !== rootResolved) {
      throw new Error(`scaffold resolved path escaped root: ${f.path}`);
    }
    absolute_paths.push(abs);
  }
  return { absolute_paths, relative_paths: result.files.map((f) => f.path) };
}

export function renderContractStub(def: OfficialCrewDefinition): string {
  return `/** Scaffold — executable:false. Complete Launch Standard before publish. */
export const SCAFFOLD_CREW_ID = ${JSON.stringify(def.id)};
export const SCAFFOLD_CONTRACT = ${JSON.stringify(
    {
      id: def.id,
      primary_output: def.primary_output,
      face_lock_guaranteed: false,
      steps: def.steps,
      blockers: def.blockers,
      executable: false,
    },
    null,
    2,
  )} as const;
`;
}

export function renderManifestStub(def: OfficialCrewDefinition): string {
  return JSON.stringify(
    {
      crew_id: def.id,
      executable_allowed: false,
      is_scaffold: true,
      note: 'Scaffold stub — not a live generation',
      preview_lineage: null,
    },
    null,
    2,
  );
}

// Keep join import used for potential callers
void join;
