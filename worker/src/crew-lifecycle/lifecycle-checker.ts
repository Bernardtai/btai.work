/**
 * Official Crew lifecycle checker — byte-level evidence; no manifest self-trust.
 * executable:true requires FAIL (not WARN) when lineage/semantic/review missing.
 * Blocking WARN also fails publish.
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  OFFICIAL_MARKETS_CREW_IDS,
  assertHandoffChain,
  OFFICIAL_CREW_CONTRACTS,
  type OfficialMarketsCrewId,
} from '../catalog/official-crew-contract';
import { loadSeedCatalog } from '../catalog/seed';
import { assertPreviewLineage } from '../catalog/preview-lineage';
import {
  validateDocxSemantics,
  validateTextPackSemantics,
  validateMp4Semantics,
  validateImageSemantics,
  validatePdfSemantics,
} from '../catalog/semantic-quality-gates';
import {
  projectCrewDefinition,
  validateDefinitionShape,
  loadCrewManifest,
  manifestDirForCrew,
} from './definition';
import {
  constraintsToStageResults,
  seedreamPixelsForWorker,
} from './capability-adapters';
import {
  assertExactPreviewLineage,
  validateArtifactEnvelopeOnDisk,
  sha256Hex,
} from './artifact-envelope';
import { resolveOfficialCrewInputMode } from './input-mode';
import type {
  CrewLifecycleReport,
  PreflightContext,
  StageResult,
} from './types';

function repoRoot(): string {
  const metaUrl = import.meta.url;
  if (typeof metaUrl !== 'string' || !metaUrl) {
    throw new Error('lifecycle-checker requires Node import.meta.url');
  }
  return join(dirname(fileURLToPath(metaUrl)), '../../..');
}

function pass(stage: StageResult['stage'], detail: string, evidence?: string[]): StageResult {
  return { stage, verdict: 'PASS', detail, evidence };
}
function fail(stage: StageResult['stage'], detail: string, evidence?: string[]): StageResult {
  return { stage, verdict: 'FAIL', detail, evidence };
}
function warn(stage: StageResult['stage'], detail: string, evidence?: string[]): StageResult {
  return { stage, verdict: 'WARN', detail, evidence };
}

/** Primary sample files for byte checks (design + public preview). */
type SampleLayout = {
  mime: string;
  outputs: Array<{ name: string; path: string }>;
  preview?: { path: string };
  source_name?: string;
};

function sampleLayoutFor(crewId: string, manifest: Record<string, unknown>): SampleLayout | null {
  const dir = manifestDirForCrew(crewId);
  if (!dir) return null;
  const base = `design/official-crews/${dir}`;

  switch (crewId) {
    case 'official.structured-pdf-studio':
      return {
        mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        outputs: [{ name: 'sample_docx', path: `${base}/sample.docx` }],
        preview: { path: 'apps/web/public/crew-samples/proposal-preview.jpg' },
        source_name: 'sample_docx',
      };
    case 'official.social-post-pack':
      return {
        mime: 'image/png',
        outputs: [
          { name: 'post-1.png', path: `${base}/post-1.png` },
          { name: 'post-2.png', path: `${base}/post-2.png` },
          { name: 'post-3.png', path: `${base}/post-3.png` },
        ],
        preview: { path: 'apps/web/public/crew-samples/social-post-post-1.png' },
        source_name: 'post-1.png',
      };
    case 'official.qa-polished-brief-pack':
      return {
        mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        outputs: [{ name: 'brief.docx', path: `${base}/brief.docx` }],
        preview: { path: 'apps/web/public/crew-samples/qa-brief-poster.png' },
        source_name: 'brief.docx',
      };
    case 'official.brand-visual-draft':
      return {
        mime: 'image/png',
        outputs: [{ name: 'key-visual.png', path: `${base}/key-visual.png` }],
        preview: { path: 'apps/web/public/crew-samples/brand-visual-key.png' },
        source_name: 'key-visual.png',
      };
    case 'official.photo-restyle-size-pack':
      return {
        mime: 'image/png',
        outputs: [{ name: 'restyle.png', path: `${base}/restyle.png` }],
        preview: { path: 'apps/web/public/crew-samples/photo-restyle-preview.jpg' },
        source_name: 'restyle.png',
      };
    case 'official.mobile-wallpaper-outpaint':
      return {
        mime: 'image/png',
        outputs: [{ name: 'outpaint.png', path: `${base}/outpaint.png` }],
        preview: { path: 'apps/web/public/crew-samples/wallpaper-outpaint-preview.jpg' },
        source_name: 'outpaint.png',
      };
    case 'official.snow-scene-short':
      return {
        mime: 'video/mp4',
        outputs: [{ name: 'sample.mp4', path: 'apps/web/public/crew-samples/snow-scene-sample.mp4' }],
        preview: { path: 'apps/web/public/crew-samples/snow-scene-poster.jpg' },
        source_name: 'sample.mp4',
      };
    case 'official.short-video-mux':
      return {
        mime: 'video/mp4',
        outputs: [{ name: 'muxed.mp4', path: `${base}/muxed.mp4` }],
        preview: { path: 'apps/web/public/crew-samples/short-video-mux-poster.jpg' },
        source_name: 'muxed.mp4',
      };
    case 'official.idea-to-video-concept':
      return {
        mime: 'video/mp4',
        outputs: [
          {
            name: 'concept.mp4',
            path: 'apps/web/public/crew-samples/idea-to-video-concept.mp4',
          },
        ],
        preview: { path: 'apps/web/public/crew-samples/idea-to-video-poster.jpg' },
        source_name: 'concept.mp4',
      };
    case 'official.research-brief':
      return {
        mime: 'text/markdown; charset=utf-8',
        outputs: [{ name: 'brief.md', path: `${base}/brief.md` }],
        preview: { path: 'apps/web/public/crew-samples/knowledge-brief-preview.png' },
        source_name: 'brief.md',
      };
    case 'official.document-intelligence':
      return {
        mime: 'text/markdown; charset=utf-8',
        outputs: [
          { name: 'intelligence-report.md', path: `${base}/intelligence-report.md` },
        ],
        preview: {
          path: 'apps/web/public/crew-samples/document-intelligence-preview.png',
        },
        source_name: 'intelligence-report.md',
      };
    case 'official.structured-illustrated-pdf':
      return {
        mime: 'application/pdf',
        outputs: [{ name: 'output.pdf', path: `${base}/output.pdf` }],
        preview: {
          path: 'apps/web/public/crew-samples/illustrated-pdf-preview.png',
        },
        source_name: 'output.pdf',
      };
    default: {
      // Fallback: use first hash key if file exists under artifacts list
      const artifacts = Array.isArray(manifest.artifacts)
        ? (manifest.artifacts as string[])
        : [];
      if (artifacts[0] && existsSync(join(repoRoot(), artifacts[0]))) {
        return {
          mime: 'application/octet-stream',
          outputs: [{ name: 'primary', path: artifacts[0] }],
        };
      }
      return null;
    }
  }
}

function checkContract(crewId: OfficialMarketsCrewId): StageResult {
  const contract = OFFICIAL_CREW_CONTRACTS[crewId];
  if (!contract) return fail('contract', 'missing contract');
  try {
    assertHandoffChain(contract);
  } catch (e) {
    return fail('contract', e instanceof Error ? e.message : String(e));
  }
  const shape = validateDefinitionShape(projectCrewDefinition(crewId));
  if (!shape.ok) return fail('contract', shape.reason);
  return pass('contract', `steps=${contract.steps.length} handoff ok`);
}

function checkInputMode(crewId: string, ctx: PreflightContext): StageResult {
  let canonical;
  try {
    canonical = resolveOfficialCrewInputMode(crewId);
  } catch (e) {
    return fail('input_mode', e instanceof Error ? e.message : String(e));
  }
  const mode = ctx.input_mode_override ?? canonical;
  if (ctx.input_mode_override && mode.purpose !== canonical.purpose) {
    return fail(
      'input_mode',
      `input mode mismatch: got ${mode.purpose}, expected ${canonical.purpose}`,
    );
  }
  return pass('input_mode', `purpose=${mode.purpose}`);
}

function buildPreflightCtx(
  crewId: string,
  ctx: PreflightContext,
): PreflightContext {
  const def = projectCrewDefinition(crewId);
  const next: PreflightContext = { ...ctx };

  // Concrete Seedream size from worker defaults when constraint present
  if (def.provider_constraints.some((c) => c.kind === 'seedream_pixels')) {
    if (next.image_pixels == null && next.width == null) {
      for (const step of def.steps) {
        const px = seedreamPixelsForWorker(step.worker_id);
        if (px) {
          next.image_pixels = px;
          break;
        }
      }
      // Brand/social use Seedream via graphic_designer — default 2048²
      if (next.image_pixels == null) {
        next.image_pixels = 2048 * 2048;
      }
    }
  }

  // Concrete outpaint extents from wallpaper contract defaults when needed
  if (def.provider_constraints.some((c) => c.kind === 'outpaint_positive_extents')) {
    if (!next.outpaint_extents) {
      // 1024² → 1080×1920: top+bottom = 896, left+right = 56
      next.outpaint_extents = { top: 448, bottom: 448, left: 28, right: 28 };
    }
  }

  // Riverflow: assert NP absent in audit
  if (def.provider_constraints.some((c) => c.kind === 'riverflow_no_negative_prompt')) {
    if (next.includes_negative_prompt === undefined) {
      next.includes_negative_prompt = false;
    }
  }

  // Video processor: lifecycle-check injects catalog audit snapshot (not live probe).
  // Execution paths (mux/snow) still call resolveVideoProcessorHealthSnapshot / health().
  if (
    def.provider_constraints.some(
      (c) =>
        c.kind === 'video_processor_health' || c.kind === 'video_processor_mux_optional',
    ) &&
    !next.capability_health?.['video_processor']
  ) {
    const seed = loadSeedCatalog();
    const vp = seed.workers.find((w) => /video_processor/i.test(w.id));
    const ready = vp?.runtime_ready === true;
    next.capability_health = {
      ...next.capability_health,
      video_processor: {
        runtime_ready_static: ready,
        // Audit stand-in from catalog only — must not be copied into execution pipelines.
        dependency_healthy: ready,
        backend: 'catalog_audit',
        notes:
          'lifecycle-check catalog audit; execution must probe live health (never hardcode true)',
      },
    };
  }

  return next;
}

function checkQuoteCeiling(crewId: string): StageResult {
  const def = projectCrewDefinition(crewId);
  if (def.executable && (def.quote_ceiling.ceiling_credits == null || def.quote_ceiling.ceiling_credits <= 0)) {
    return fail('quote_ceiling', 'executable crew missing positive quote ceiling');
  }
  if (def.quote_ceiling.ceiling_credits == null) {
    return fail('quote_ceiling', 'ceiling not set');
  }
  return pass('quote_ceiling', `${def.quote_ceiling.ceiling_credits} Credits`);
}

function checkRuntimeHealth(crewId: string, ctx: PreflightContext): StageResult {
  const def = projectCrewDefinition(crewId);
  const seed = loadSeedCatalog();
  const workers = new Map(seed.workers.map((w) => [w.id, w]));

  for (const req of def.capability_requirements) {
    const w = workers.get(req.worker_id);
    if (!w) return fail('runtime_health', `worker missing: ${req.worker_id}`);
    if (w.runtime_ready !== true && req.dependency === 'hard') {
      return fail('runtime_health', `hard dependency ${req.worker_id} not runtime_ready`);
    }
  }

  const vpConstraint = def.provider_constraints.find(
    (c) => c.kind === 'video_processor_health' || c.kind === 'video_processor_mux_optional',
  );
  if (vpConstraint) {
    const health = ctx.capability_health?.['video_processor'];
    if (health && !health.dependency_healthy) {
      if (vpConstraint.kind === 'video_processor_health') {
        return fail(
          'runtime_health',
          'video_processor static ready but dependency unhealthy — hard mux blocked',
        );
      }
      return warn(
        'runtime_health',
        'video_processor unhealthy — optional mux deferred',
      );
    }
  }
  return pass('runtime_health', 'step workers runtime_ready (static)');
}

function extractReview(manifest: Record<string, unknown>): {
  ok: boolean;
  avg?: number;
  min?: number;
  has_one?: boolean;
  detail: string;
} {
  const q = manifest.quality as Record<string, unknown> | undefined;
  const review = q?.independent_review as Record<string, unknown> | undefined;
  if (review) {
    return {
      ok: review.pass === true && review.has_one !== true,
      avg: typeof review.avg === 'number' ? review.avg : undefined,
      min: typeof review.min === 'number' ? review.min : undefined,
      has_one: review.has_one === true,
      detail: `independent_review avg=${review.avg} min=${review.min}`,
    };
  }
  const human = q?.human_rubric as Record<string, unknown> | undefined;
  if (human && typeof human.avg === 'number') {
    const min = typeof human.min === 'number' ? human.min : human.avg;
    return {
      ok: human.avg >= 4 && min >= 4,
      avg: human.avg,
      min,
      has_one: false,
      detail: `human_rubric avg=${human.avg} min=${min}`,
    };
  }
  if (typeof q?.blind_avg === 'number' && q.blind_avg >= 4) {
    return {
      ok: true,
      avg: q.blind_avg as number,
      min: typeof q.blind_min === 'number' ? (q.blind_min as number) : undefined,
      detail: `blind_avg=${q.blind_avg}`,
    };
  }
  const blindObj = q?.blind as Record<string, unknown> | undefined;
  if (blindObj && typeof blindObj.avg === 'number' && blindObj.pass === true) {
    return {
      ok: true,
      avg: blindObj.avg as number,
      min: typeof blindObj.min === 'number' ? (blindObj.min as number) : undefined,
      detail: `quality.blind avg=${blindObj.avg}`,
    };
  }
  return { ok: false, detail: 'no independent_review / human_rubric / blind_avg' };
}

function checkEvidenceStages(
  crewId: string,
  ctx: PreflightContext,
  executable: boolean,
): StageResult[] {
  const results: StageResult[] = [];
  const manifest = loadCrewManifest(crewId);

  if (ctx.force_missing_preview_lineage) {
    results.push(fail('preview_lineage', 'forced missing preview_lineage (red fixture)'));
    results.push(fail('artifact_envelope', 'blocked by missing lineage'));
    results.push(fail('semantic_quality', 'blocked by missing lineage'));
    results.push(fail('independent_review', 'blocked by missing lineage'));
    return results;
  }

  if (!manifest) {
    const v = executable ? fail : warn;
    results.push(v('artifact_envelope', 'manifest missing'));
    results.push(v('preview_lineage', 'manifest missing'));
    results.push(v('semantic_quality', 'manifest missing'));
    results.push(v('independent_review', 'manifest missing'));
    return results;
  }

  const lineageRaw = ctx.preview_lineage ?? manifest.preview_lineage;
  if (!lineageRaw) {
    const v = executable ? fail : warn;
    results.push(v('preview_lineage', 'preview_lineage missing'));
  } else {
    const lin = assertPreviewLineage(lineageRaw);
    if (!lin.ok) {
      results.push(fail('preview_lineage', lin.reason));
    }
  }

  const layout = sampleLayoutFor(crewId, manifest);
  const hashMap = {
    ...((manifest.artifact_hash ?? {}) as Record<string, string>),
    ...((manifest.hashes ?? {}) as Record<string, string>),
  };

  if (!layout) {
    results.push(
      executable
        ? fail('artifact_envelope', 'no sample layout for byte checks')
        : warn('artifact_envelope', 'no sample layout'),
    );
  } else {
    // Claimed SHA required for executable — never self-heal with diskSha.
    const outputs = layout.outputs.map((o) => {
      const claimedRaw = hashMap[o.name];
      const claimed =
        typeof claimedRaw === 'string' && claimedRaw.trim()
          ? claimedRaw.toLowerCase()
          : '';
      return { name: o.name, path: o.path, claimed_sha256: claimed };
    });

    if (ctx.force_missing_claimed_hashes || outputs.some((o) => !o.claimed_sha256)) {
      const v = executable ? fail : warn;
      results.push(
        v(
          'artifact_envelope',
          ctx.force_missing_claimed_hashes
            ? 'forced missing claimed SHA (red fixture)'
            : 'claimed SHA missing for output artifact — no diskSha self-heal',
        ),
      );
      if (executable) {
        return results;
      }
    }

    let previewClaim: { path: string; claimed_sha256: string } | undefined;
    if (layout.preview && lineageRaw && typeof lineageRaw === 'object') {
      const pl = lineageRaw as Record<string, unknown>;
      const previewSha =
        typeof pl.preview_sha256 === 'string' ? pl.preview_sha256.toLowerCase() : '';
      if (!previewSha) {
        const v = executable ? fail : warn;
        results.push(v('preview_lineage', 'preview_sha256 missing in lineage — no diskSha self-heal'));
        if (executable) return results;
      } else {
        previewClaim = { path: layout.preview.path, claimed_sha256: previewSha };
      }
    } else if (layout.preview && executable) {
      results.push(fail('preview_lineage', 'preview claimed SHA unavailable'));
      return results;
    }

    // Align lineage source with primary output hash when present
    if (lineageRaw && typeof lineageRaw === 'object' && layout.source_name) {
      const pl = { ...(lineageRaw as Record<string, unknown>) };
      const primary = outputs.find((o) => o.name === layout.source_name) ?? outputs[0];
      if (primary && typeof pl.source_artifact_sha256 !== 'string') {
        // Do not invent from disk — require claimed
        if (executable && !primary.claimed_sha256) {
          results.push(fail('preview_lineage', 'source_artifact_sha256 missing'));
          return results;
        }
      }
    }

    const disk = validateArtifactEnvelopeOnDisk({
      crew_id: crewId,
      mime: layout.mime,
      root: repoRoot(),
      outputs: outputs.filter((o) => o.claimed_sha256),
      preview: previewClaim,
      lineage: lineageRaw,
    });

    if (!disk.ok) {
      results.push(fail('artifact_envelope', disk.reason));
      if (lineageRaw) {
        results.push(fail('preview_lineage', disk.reason));
      }
    } else {
      results.push(pass('artifact_envelope', `disk SHA ok outputs=${outputs.length}`));
      if (lineageRaw) {
        const exact = assertExactPreviewLineage(disk.envelope, lineageRaw);
        if (!exact.ok) {
          results.push(fail('preview_lineage', exact.reason));
        } else if (!results.some((r) => r.stage === 'preview_lineage' && r.verdict === 'FAIL')) {
          results.push(pass('preview_lineage', `renderer=${exact.lineage.renderer}`));
        }
      }
    }

    // Semantic gates on real bytes (not verdict strings)
    const primary = layout.outputs[0];
    if (primary && existsSync(join(repoRoot(), primary.path))) {
      const bytes = readFileSync(join(repoRoot(), primary.path));
      if (layout.mime.includes('wordprocessingml') || layout.mime.includes('docx')) {
        const gates = validateDocxSemantics(bytes, { minChars: 100, minHeadings: 1 });
        const bad = gates.filter((g) => !g.ok);
        if (bad.length) {
          results.push(fail('semantic_quality', bad.map((g) => g.gate_id).join(',')));
        } else {
          results.push(pass('semantic_quality', `docx gates ${gates.length}`));
        }
      } else if (layout.mime.startsWith('text/markdown') || primary.path.endsWith('.md')) {
        const text = bytes.toString('utf8');
        const gates = validateTextPackSemantics(text, {
          minChars: 80,
          forbiddenClaims: [/live web search enabled/i, /OCR complete/i],
          requiredSections:
            crewId.includes('research') || crewId.includes('document')
              ? []
              : undefined,
        });
        const honestyOk =
          (!crewId.includes('research') || /assumption|source|not live|honest/i.test(text)) &&
          (!crewId.includes('document') || /not ocr|born-digital|extract/i.test(text));
        const bad = gates.filter((g) => !g.ok);
        results.push(
          bad.length === 0 && honestyOk
            ? pass('semantic_quality', `text gates ${gates.length}`)
            : fail('semantic_quality', 'markdown semantic/honesty fail'),
        );
      } else if (layout.mime === 'image/png' || layout.mime === 'image/jpeg') {
        const gates = validateImageSemantics(bytes, {});
        const bad = gates.filter((g) => !g.ok);
        results.push(
          bad.length === 0
            ? pass('semantic_quality', `image gates ${gates.length}`)
            : fail('semantic_quality', bad.map((g) => g.gate_id).join(',')),
        );
      } else if (layout.mime === 'video/mp4') {
        const gates = validateMp4Semantics(bytes, {});
        const bad = gates.filter((g) => !g.ok);
        results.push(
          bad.length === 0
            ? pass('semantic_quality', `mp4 gates ${gates.length}`)
            : fail('semantic_quality', bad.map((g) => g.gate_id).join(',')),
        );
      } else if (layout.mime === 'application/pdf') {
        const gates = validatePdfSemantics(bytes, {});
        const bad = gates.filter((g) => !g.ok);
        results.push(
          bad.length === 0
            ? pass('semantic_quality', `pdf gates ${gates.length}`)
            : fail('semantic_quality', bad.map((g) => g.gate_id).join(',')),
        );
      } else if (!results.some((r) => r.stage === 'semantic_quality')) {
        results.push(
          executable
            ? fail('semantic_quality', 'no semantic gate for mime')
            : warn('semantic_quality', 'no semantic gate'),
        );
      }
    } else if (!results.some((r) => r.stage === 'semantic_quality')) {
      results.push(
        executable
          ? fail('semantic_quality', 'primary sample missing on disk')
          : warn('semantic_quality', 'primary sample missing'),
      );
    }
  }

  const review = extractReview(manifest);
  if (!review.ok) {
    results.push(
      executable
        ? fail('independent_review', review.detail)
        : warn('independent_review', review.detail),
    );
  } else {
    results.push(pass('independent_review', review.detail));
  }

  // Ensure stages exist
  for (const stage of [
    'artifact_envelope',
    'preview_lineage',
    'semantic_quality',
    'independent_review',
  ] as const) {
    if (!results.some((r) => r.stage === stage)) {
      results.push(
        executable ? fail(stage, 'missing stage result') : warn(stage, 'missing stage result'),
      );
    }
  }

  return results;
}

function checkPublish(crewId: string, stages: StageResult[], executable: boolean): StageResult {
  const hardFails = stages.filter((s) => s.verdict === 'FAIL');
  const blockingWarns = stages.filter(
    (s) =>
      s.verdict === 'WARN' &&
      [
        'preview_lineage',
        'semantic_quality',
        'independent_review',
        'artifact_envelope',
        'capability_preflight',
      ].includes(s.stage) &&
      // Optional mux_deferred is an allowed WARN for Snow — not a publish blocker.
      !/mux_deferred/i.test(s.detail),
  );
  if (executable && hardFails.length > 0) {
    return fail(
      'publish_invariant',
      `executable:true but ${hardFails.length} stage FAIL(s)`,
      hardFails.map((s) => s.stage),
    );
  }
  if (executable && blockingWarns.length > 0) {
    return fail(
      'publish_invariant',
      `executable:true but blocking WARN(s): ${blockingWarns.map((w) => w.stage).join(',')}`,
    );
  }
  const seed = loadSeedCatalog();
  const crew = seed.crews.find((c) => c.id === crewId);
  if (executable && (!crew?.poster || crew.poster.is_scaffold === true)) {
    return fail('publish_invariant', 'executable with scaffold poster');
  }
  return pass(
    'publish_invariant',
    executable ? 'executable + gates clear' : 'executable:false',
  );
}

function checkLedgerDocsCatalog(crewId: string): StageResult {
  const ledgerPath = join(repoRoot(), 'design/official-crews/cost-ledger.json');
  if (!existsSync(ledgerPath)) {
    return fail('ledger_docs_catalog', 'cost-ledger.json missing');
  }
  const ledger = JSON.parse(readFileSync(ledgerPath, 'utf8')) as {
    total_actual_provider_usd: number;
    entries?: Array<{ actual_provider_usd?: number }>;
  };
  const expectedTotal = 2.353258;
  if (Math.abs(ledger.total_actual_provider_usd - expectedTotal) > 1e-6) {
    return fail(
      'ledger_docs_catalog',
      `ledger total drifted: ${ledger.total_actual_provider_usd} (expected ${expectedTotal})`,
    );
  }
  if (Array.isArray(ledger.entries)) {
    const sum = ledger.entries.reduce(
      (s, e) => s + (typeof e.actual_provider_usd === 'number' ? e.actual_provider_usd : 0),
      0,
    );
    if (Math.abs(sum - ledger.total_actual_provider_usd) > 1e-5) {
      return fail(
        'ledger_docs_catalog',
        `ledger entries sum ${sum} ≠ total ${ledger.total_actual_provider_usd}`,
      );
    }
  }
  if (!(ledger.total_actual_provider_usd < 4.5)) {
    return fail('ledger_docs_catalog', 'ledger exceeds batch ceiling 4.50');
  }
  const seed = loadSeedCatalog();
  if (!seed.crews.some((c) => c.id === crewId)) {
    return fail('ledger_docs_catalog', `crew ${crewId} not in catalog seed`);
  }
  if (!OFFICIAL_MARKETS_CREW_IDS.includes(crewId as OfficialMarketsCrewId)) {
    return fail('ledger_docs_catalog', 'crew not in OFFICIAL_MARKETS_CREW_IDS');
  }
  if (!manifestDirForCrew(crewId)) {
    return fail('ledger_docs_catalog', 'manifest dir not discoverable');
  }
  return pass('ledger_docs_catalog', `ledger USD ${ledger.total_actual_provider_usd}`);
}

export type CheckCrewOptions = {
  ctx?: PreflightContext;
  skipManifest?: boolean;
};

export function checkCrew(
  crewId: string,
  opts: CheckCrewOptions = {},
): CrewLifecycleReport {
  const ctxIn = opts.ctx ?? {};
  const stages: StageResult[] = [];

  if (!OFFICIAL_MARKETS_CREW_IDS.includes(crewId as OfficialMarketsCrewId)) {
    return {
      crew_id: crewId,
      executable_allowed: false,
      overall: 'FAIL',
      markets_executable: false,
      stages: [fail('contract', 'not an official Markets crew id')],
    };
  }

  const id = crewId as OfficialMarketsCrewId;
  const seed = loadSeedCatalog();
  const executable = seed.crews.find((c) => c.id === id)?.executable === true;
  const ctx = buildPreflightCtx(id, ctxIn);

  stages.push(checkContract(id));
  stages.push(checkInputMode(id, ctx));

  const def = projectCrewDefinition(id);
  stages.push(...constraintsToStageResults(def.provider_constraints, ctx));
  stages.push(checkQuoteCeiling(id));
  stages.push(checkRuntimeHealth(id, ctx));

  if (!opts.skipManifest || ctx.force_missing_preview_lineage || ctx.preview_lineage !== undefined) {
    if (opts.skipManifest && !ctx.force_missing_preview_lineage && ctx.preview_lineage === undefined) {
      // skip
    } else {
      stages.push(...checkEvidenceStages(id, ctx, executable === true));
    }
  }

  stages.push(checkPublish(id, stages, executable === true));
  stages.push(checkLedgerDocsCatalog(id));

  // Blocking WARN on executable → overall FAIL
  const overall =
    stages.some((s) => s.verdict === 'FAIL') ||
    (executable === true &&
      stages.some(
        (s) =>
          s.verdict === 'WARN' &&
          ['preview_lineage', 'semantic_quality', 'independent_review', 'artifact_envelope'].includes(
            s.stage,
          ),
      ))
      ? 'FAIL'
      : 'PASS';

  return {
    crew_id: id,
    executable_allowed: overall === 'PASS' && executable === true,
    overall,
    markets_executable: overall === 'PASS' && executable === true,
    stages,
  };
}

export function checkAllOfficialCrews(opts: CheckCrewOptions = {}): CrewLifecycleReport[] {
  return OFFICIAL_MARKETS_CREW_IDS.map((id) => checkCrew(id, opts));
}

export function summarizeReports(reports: CrewLifecycleReport[]): {
  pass: number;
  fail: number;
  all_pass: boolean;
  failures: Array<{ crew_id: string; failed_stages: string[] }>;
} {
  const failures = reports
    .filter((r) => r.overall === 'FAIL')
    .map((r) => ({
      crew_id: r.crew_id,
      failed_stages: r.stages
        .filter((s) => s.verdict === 'FAIL' || s.verdict === 'WARN')
        .filter((s) => s.verdict === 'FAIL')
        .map((s) => s.stage),
    }));
  return {
    pass: reports.filter((r) => r.overall === 'PASS').length,
    fail: failures.length,
    all_pass: failures.length === 0,
    failures,
  };
}
