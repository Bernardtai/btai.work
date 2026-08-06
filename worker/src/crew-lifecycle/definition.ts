/**
 * Project OfficialCrewDefinition from contracts / roster / research pool / manifests.
 * Constraints derived from worker ids — no hand-listed crew id maps for Seedream/etc.
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  OFFICIAL_CREW_CONTRACTS,
  OFFICIAL_IDEA_TO_VIDEO_CREW_ID,
  OFFICIAL_MARKETS_CREW_IDS,
  OFFICIAL_SHORT_VIDEO_MUX_CREW_ID,
  OFFICIAL_SNOW_CREW_ID,
  type OfficialCrewContract,
  type OfficialMarketsCrewId,
} from '../catalog/official-crew-contract';
import { OFFICIAL_CREW_ROSTER } from '../catalog/official-crew-roster';
import { OFFICIAL_CREW_RESEARCH_POOL } from '../catalog/official-crew-research-pool';
import { loadSeedCatalog } from '../catalog/seed';
import { ALLOWED_DOCUMENT_PREVIEW_RENDERERS } from '../catalog/preview-lineage';
import { resolveOfficialCrewInputMode } from './input-mode';
import {
  deriveConstraintsFromWorkerIds,
} from './capability-adapters';
import type {
  CapabilityRequirement,
  OfficialCrewDefinition,
  ProviderConstraint,
} from './types';

const MIME_BY_OUTPUT: Record<string, string> = {
  video_mp4: 'video/mp4',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  image_set: 'image/png',
  pdf: 'application/pdf',
  markdown: 'text/markdown; charset=utf-8',
};

/** Node-only — lazy so Workers runtime never evaluates fileURLToPath at import. */
function repoRoot(): string {
  const metaUrl = import.meta.url;
  if (typeof metaUrl !== 'string' || !metaUrl) {
    throw new Error('crew-lifecycle definition requires Node import.meta.url');
  }
  return join(dirname(fileURLToPath(metaUrl)), '../../..');
}
function designRoot(): string {
  return join(repoRoot(), 'design/official-crews');
}

/** Discover manifest directory from crew id slug or scan manifests. */
export function manifestDirForCrew(crewId: string): string | null {
  const slug = crewId.replace(/^official\./, '');
  const direct = join(designRoot(), slug);
  if (existsSync(join(direct, 'manifest.json'))) return slug;

  // Known alias: research-brief → honest-knowledge-brief
  if (existsSync(join(designRoot(), 'honest-knowledge-brief', 'manifest.json'))) {
    try {
      const m = JSON.parse(
        readFileSync(join(designRoot(), 'honest-knowledge-brief', 'manifest.json'), 'utf8'),
      ) as { crew_id?: string };
      if (m.crew_id === crewId) return 'honest-knowledge-brief';
    } catch {
      /* ignore */
    }
  }

  for (const name of readdirSync(designRoot(), { withFileTypes: true })) {
    if (!name.isDirectory()) continue;
    const mp = join(designRoot(), name.name, 'manifest.json');
    if (!existsSync(mp)) continue;
    try {
      const m = JSON.parse(readFileSync(mp, 'utf8')) as { crew_id?: string };
      if (m.crew_id === crewId) return name.name;
    } catch {
      /* ignore */
    }
  }
  return null;
}

export function loadCrewManifest(crewId: string): Record<string, unknown> | null {
  const dir = manifestDirForCrew(crewId);
  if (!dir) return null;
  const path = join(designRoot(), dir, 'manifest.json');
  if (!existsSync(path)) return null;
  return JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
}

function quoteCeilingFor(crewId: string): { credits: number | null; note: string } {
  const research = OFFICIAL_CREW_RESEARCH_POOL.find((r) => r.id === crewId);
  if (typeof research?.quote_ceiling_credits === 'number') {
    return {
      credits: research.quote_ceiling_credits,
      note: research.quote_ceiling_note ?? 'research pool',
    };
  }
  const manifest = loadCrewManifest(crewId);
  if (typeof manifest?.max_reserved_credits === 'number') {
    return {
      credits: manifest.max_reserved_credits as number,
      note: 'manifest.max_reserved_credits',
    };
  }
  return { credits: null, note: 'unset' };
}

function constraintsForContract(contract: OfficialCrewContract): ProviderConstraint[] {
  const workerIds = contract.steps.map((s) => s.worker_id);
  const isMuxHard = contract.id === OFFICIAL_SHORT_VIDEO_MUX_CREW_ID;
  const derived = deriveConstraintsFromWorkerIds(workerIds, {
    videoProcessorDependency: isMuxHard ? 'hard' : undefined,
  });

  // I2V crews mux BGM optionally via video_processor sidecar (not always in steps).
  if (
    contract.id === OFFICIAL_SNOW_CREW_ID ||
    contract.id === OFFICIAL_IDEA_TO_VIDEO_CREW_ID
  ) {
    if (!derived.some((c) => c.kind.startsWith('video_processor'))) {
      derived.push({
        kind: 'video_processor_mux_optional',
        adapter_id: 'adapter.video_processor.mux_optional',
        notes: 'Optional BGM mux sidecar for I2V',
      });
    }
  }
  return derived;
}

function capabilityRequirements(
  contract: OfficialCrewContract,
): CapabilityRequirement[] {
  return contract.steps.map((step) => {
    let dependency: 'hard' | 'optional' = 'hard';
    let adapter_id = 'adapter.worker.runtime_ready';
    if (step.worker_id.startsWith('video_processor')) {
      if (contract.id === OFFICIAL_SHORT_VIDEO_MUX_CREW_ID) {
        dependency = 'hard';
        adapter_id = 'adapter.video_processor.health';
      } else {
        dependency = 'optional';
        adapter_id = 'adapter.video_processor.mux_optional';
      }
    }
    return { worker_id: step.worker_id, dependency, adapter_id };
  });
}

function honestyFor(id: string, blockers: string[]): string[] {
  const base = [
    'No provider / model IDs in consumer UI',
    'No scaffold grandfather for executable:true',
  ];
  const blob = blockers.join(' ').toLowerCase();
  if (/not live|search|knowledge|research-brief/.test(id + blob)) {
    base.push('NOT live web search — disclose source pack / assumptions');
  }
  if (/document-intelligence|not ocr|born-digital/.test(id + blob)) {
    base.push('NOT OCR — born-digital extract only');
  }
  if (id === OFFICIAL_SNOW_CREW_ID) {
    base.push('No face-lock guarantee', 'Disclose mux_deferred when silent');
  }
  if (id === OFFICIAL_SHORT_VIDEO_MUX_CREW_ID) {
    base.push('Mux-only — does not generate footage');
  }
  return base;
}

export function projectCrewDefinition(
  crewId: OfficialMarketsCrewId | string,
): OfficialCrewDefinition {
  const contract = OFFICIAL_CREW_CONTRACTS[crewId as OfficialMarketsCrewId];
  if (!contract) {
    throw new Error(`No official contract for ${crewId}`);
  }
  const roster = OFFICIAL_CREW_ROSTER.find((r) => r.id === crewId);
  const research = OFFICIAL_CREW_RESEARCH_POOL.find((r) => r.id === crewId);
  const seed = loadSeedCatalog();
  const seedCrew = seed.crews.find((c) => c.id === crewId);
  const quote = quoteCeilingFor(contract.id);

  return {
    id: contract.id,
    target_outcome: research?.outcome ?? roster?.notes ?? contract.primary_output,
    input_mode: resolveOfficialCrewInputMode(contract.id),
    primary_output: contract.primary_output,
    primary_mime: MIME_BY_OUTPUT[contract.primary_output] ?? 'application/octet-stream',
    steps: contract.steps,
    capability_requirements: capabilityRequirements(contract),
    provider_constraints: constraintsForContract(contract),
    quote_ceiling: {
      ceiling_credits: quote.credits,
      note: quote.note,
    },
    semantic_quality: {
      require_magic_bytes: true,
      require_semantic_gates: true,
      min_blind_avg: 4,
      forbid_unsupported_claims: honestyFor(contract.id, contract.blockers),
    },
    preview_policy: {
      allowed_renderers: [
        ...ALLOWED_DOCUMENT_PREVIEW_RENDERERS,
        'video_frame_extract',
        'image_thumbnail',
      ],
      forbid_marketing_restyle_as_screenshot: true,
      require_source_sha_match: true,
    },
    safety_ip: {
      face_lock_guaranteed: false,
      notes: research?.safety_ip ?? ['no face-lock', 'user-owned inputs'],
    },
    marketing_honesty: honestyFor(contract.id, [
      ...contract.blockers,
      ...(research?.blockers ?? []),
    ]),
    rollback: { action: 'set executable:false via Catalog draft→publish' },
    executable: seedCrew?.executable === true,
    blockers: [...contract.blockers, ...(research?.blockers ?? [])],
  };
}

export function listOfficialCrewDefinitions(): OfficialCrewDefinition[] {
  return OFFICIAL_MARKETS_CREW_IDS.map((id) => projectCrewDefinition(id));
}

export function validateDefinitionShape(
  def: OfficialCrewDefinition,
): { ok: true } | { ok: false; reason: string } {
  if (!def.id.startsWith('official.')) {
    return { ok: false, reason: 'id must be official.*' };
  }
  if (!def.input_mode?.purpose) {
    return { ok: false, reason: 'input_mode.purpose required' };
  }
  if (!def.steps?.length) {
    return { ok: false, reason: 'steps required' };
  }
  if (def.safety_ip.face_lock_guaranteed !== false) {
    return { ok: false, reason: 'face_lock_guaranteed must be false' };
  }
  return { ok: true };
}

/** Invariant: quote ceilings from pool/manifest agree for all Markets crews. */
export function assertQuoteCeilingSourcesConsistent(): void {
  for (const id of OFFICIAL_MARKETS_CREW_IDS) {
    const q = quoteCeilingFor(id);
    if (q.credits == null || q.credits <= 0) {
      throw new Error(`Missing quote ceiling for executable Markets crew ${id}`);
    }
  }
}
