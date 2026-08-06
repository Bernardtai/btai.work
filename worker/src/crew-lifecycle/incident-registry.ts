/**
 * Continuous improvement — incident fixtures + red runner.
 * Exit semantics (CI default):
 * - Any unfixed / open incident → ok=false (exit non-zero)
 * - Fixed regression whose guard no longer holds → ok=false
 * - `--allow-open` (CLI): exit 0 for exploration but still labels open incidents
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { IncidentClass, IncidentFixture } from './types';
import {
  preflightRiverflowNegativePrompt,
  preflightSeedreamPixels,
  preflightVideoProcessorHealth,
} from './capability-adapters';
import {
  tryResolveOfficialCrewInputMode,
  assertInputMatchesMode,
  resolveOfficialCrewInputMode,
} from './input-mode';
import { scaffoldOfficialCrew } from './scaffold';
import { checkCrew } from './lifecycle-checker';

function repoRoot(): string {
  const metaUrl = import.meta.url;
  if (typeof metaUrl !== 'string' || !metaUrl) {
    throw new Error('incident-registry requires Node import.meta.url');
  }
  return join(dirname(fileURLToPath(metaUrl)), '../../..');
}

export function getIncidentFixtureDir(): string {
  return join(repoRoot(), 'design/official-crews/incident-fixtures');
}

export const INCIDENT_FIXTURE_DIR = getIncidentFixtureDir;

const CLASSES: IncidentClass[] = [
  'contract',
  'input',
  'preflight',
  'provider',
  'artifact',
  'semantic',
  'preview',
  'publish',
];

export type IncidentFixtureV2 = IncidentFixture & {
  failure_class: IncidentClass;
  reproducer: string;
  expected_pre_fix_failure: string;
  safe_redacted_inputs?: Record<string, string>;
  historical_red_to_green?: string;
};

export function validateIncidentFixture(
  raw: unknown,
): { ok: true; fixture: IncidentFixtureV2 } | { ok: false; reason: string } {
  if (!raw || typeof raw !== 'object') return { ok: false, reason: 'not an object' };
  const o = raw as Record<string, unknown>;
  if (typeof o.id !== 'string' || !o.id.trim()) return { ok: false, reason: 'id required' };
  const failureClass = (o.failure_class ?? o.class) as IncidentClass;
  if (!CLASSES.includes(failureClass)) {
    return { ok: false, reason: `failure_class must be one of ${CLASSES.join(',')}` };
  }
  if (typeof o.summary !== 'string' || !o.summary.trim()) {
    return { ok: false, reason: 'summary required' };
  }
  if (typeof o.red_test !== 'string' || !o.red_test.trim()) {
    return { ok: false, reason: 'red_test path required' };
  }
  if (typeof o.fixed !== 'boolean') return { ok: false, reason: 'fixed boolean required' };
  if (typeof o.reproducer !== 'string' || !o.reproducer.trim()) {
    return { ok: false, reason: 'reproducer required' };
  }
  if (typeof o.expected_pre_fix_failure !== 'string') {
    return { ok: false, reason: 'expected_pre_fix_failure required' };
  }
  const blob = JSON.stringify(o);
  if (/api[_-]?key|secret|password|Bearer\s/i.test(blob)) {
    return { ok: false, reason: 'fixture must not contain secrets' };
  }
  return {
    ok: true,
    fixture: {
      id: o.id,
      class: failureClass,
      failure_class: failureClass,
      crew_id: typeof o.crew_id === 'string' ? o.crew_id : undefined,
      summary: o.summary,
      red_test: o.red_test,
      fixed: o.fixed,
      notes: typeof o.notes === 'string' ? o.notes : undefined,
      reproducer: o.reproducer,
      expected_pre_fix_failure: o.expected_pre_fix_failure,
      safe_redacted_inputs:
        o.safe_redacted_inputs && typeof o.safe_redacted_inputs === 'object'
          ? (o.safe_redacted_inputs as Record<string, string>)
          : undefined,
      historical_red_to_green:
        typeof o.historical_red_to_green === 'string' ? o.historical_red_to_green : undefined,
    },
  };
}

export function loadIncidentFixtures(dir?: string): IncidentFixtureV2[] {
  const base = dir ?? getIncidentFixtureDir();
  if (!existsSync(base)) return [];
  const files = readdirSync(base).filter((f) => f.endsWith('.json'));
  const out: IncidentFixtureV2[] = [];
  for (const f of files) {
    const raw = JSON.parse(readFileSync(join(base, f), 'utf8')) as unknown;
    const v = validateIncidentFixture(raw);
    if (!v.ok) throw new Error(`${f}: ${v.reason}`);
    out.push(v.fixture);
  }
  return out;
}

/** Execute reproducer for a fixture. Returns ok when the intended guard still holds. */
export function executeIncidentReproducer(fixture: IncidentFixtureV2): {
  ok: boolean;
  detail: string;
} {
  switch (fixture.reproducer) {
    case 'missing_lineage_on_executable': {
      const r = checkCrew(fixture.crew_id ?? 'official.social-post-pack', {
        ctx: { force_missing_preview_lineage: true },
      });
      return { ok: r.overall === 'FAIL', detail: `overall=${r.overall}` };
    }
    case 'missing_claimed_hash': {
      const r = checkCrew(fixture.crew_id ?? 'official.brand-visual-draft', {
        ctx: { force_missing_claimed_hashes: true },
      });
      const art = r.stages.find((s) => s.stage === 'artifact_envelope');
      return {
        ok: art?.verdict === 'FAIL' && r.overall === 'FAIL',
        detail: `artifact=${art?.verdict} overall=${r.overall}`,
      };
    }
    case 'seedream_missing_size': {
      const r = preflightSeedreamPixels({});
      return { ok: r.ok === false, detail: r.detail };
    }
    case 'riverflow_negative_prompt': {
      const r = preflightRiverflowNegativePrompt({ includes_negative_prompt: true });
      return { ok: r.ok === false, detail: r.detail };
    }
    case 'video_hard_unhealthy': {
      const r = preflightVideoProcessorHealth(
        {
          capability_health: {
            video_processor: {
              runtime_ready_static: true,
              dependency_healthy: false,
              notes: 'runtime_ready≠health',
            },
          },
        },
        { dependency: 'hard' },
      );
      return { ok: r.ok === false, detail: r.detail };
    }
    case 'input_mode_unknown_or_wrong': {
      const unknown = tryResolveOfficialCrewInputMode('official.not-a-real-crew');
      const proposal = resolveOfficialCrewInputMode('official.structured-pdf-studio');
      const wrong = assertInputMatchesMode(proposal, {
        hasVideo: true,
        hasText: false,
        hasDocument: false,
        hasImage: false,
      });
      const ok = unknown.ok === false && wrong.ok === false;
      return {
        ok,
        detail: `unknown=${unknown.ok} wrong_modality=${wrong.ok} ${!wrong.ok ? wrong.reason : ''}`,
      };
    }
    case 'scaffold_traversal': {
      try {
        scaffoldOfficialCrew({
          id: 'official.foo/../bar',
          outcome: 'x',
          primary_output: 'markdown',
          primary_mime: 'text/markdown',
          worker_ids: ['writer.mid.gemini-3.5-flash-lite'],
        });
        return { ok: false, detail: 'scaffold accepted traversal' };
      } catch (e) {
        return { ok: true, detail: e instanceof Error ? e.message : String(e) };
      }
    }
    default:
      return { ok: false, detail: `unknown reproducer ${fixture.reproducer}` };
  }
}

export type IncidentRunResult = {
  /** CI default: false if any open unfixed OR any fixed regression guard failed. */
  ok: boolean;
  /** True when only open incidents blocked CI (useful with --allow-open). */
  has_open: boolean;
  /** True when a fixed fixture's guard no longer holds. */
  has_regression_failure: boolean;
  open: Array<{ id: string; detail: string }>;
  results: Array<{
    id: string;
    fixed: boolean;
    ok: boolean;
    open: boolean;
    detail: string;
  }>;
};

/**
 * Runner semantics:
 * - fixed=false → open incident; guard must still demonstrate failure (reproducer ok);
 *   presence of open → overall ok=false unless allowOpen.
 * - fixed=true → regression; reproducer must still succeed (ok); failure → ok=false always.
 */
export function runIncidentFixtures(
  fixtures?: IncidentFixtureV2[],
  opts?: { allowOpen?: boolean },
): IncidentRunResult {
  const list = fixtures ?? loadIncidentFixtures();
  const results = list.map((f) => {
    const r = executeIncidentReproducer(f);
    const open = f.fixed === false;
    return {
      id: f.id,
      fixed: f.fixed,
      ok: r.ok,
      open,
      detail: r.detail,
    };
  });
  const open = results.filter((r) => r.open).map((r) => ({ id: r.id, detail: r.detail }));
  const has_open = open.length > 0;
  const has_regression_failure = results.some((r) => r.fixed && !r.ok);
  const open_reproducer_broken = results.some((r) => r.open && !r.ok);
  const ok =
    !has_regression_failure &&
    !open_reproducer_broken &&
    (opts?.allowOpen ? true : !has_open);
  return { ok, has_open, has_regression_failure, open, results };
}

/** Keep in sync with design/official-crews/incident-fixtures/*.json */
export const STRUCTURAL_INCIDENT_SEEDS: IncidentFixtureV2[] = [
  {
    id: 'inc-input-mode-guess-by-id',
    class: 'input',
    failure_class: 'input',
    crew_id: 'official.structured-pdf-studio',
    summary: 'UI/Run mapped input by crew-id heuristics; text crews could inherit snow photo upload',
    red_test: 'worker/src/crew-lifecycle/lifecycle-structural.test.ts',
    fixed: true,
    reproducer: 'input_mode_unknown_or_wrong',
    expected_pre_fix_failure: 'unknown mode defaulted to snow_photo',
    historical_red_to_green: 'OFFICIAL_CREW_INPUT_MODES JSON + fail-closed unknown',
  },
  {
    id: 'inc-preview-download-not-homologous',
    class: 'preview',
    failure_class: 'preview',
    crew_id: 'official.social-post-pack',
    summary: 'executable missing lineage previously WARN/PASS',
    red_test: 'worker/src/crew-lifecycle/review-gaps.red.test.ts',
    fixed: true,
    reproducer: 'missing_lineage_on_executable',
    expected_pre_fix_failure: 'overall PASS with WARN lineage',
    historical_red_to_green: 'force_missing_preview_lineage → FAIL',
  },
  {
    id: 'inc-runtime-ready-ne-health',
    class: 'preflight',
    failure_class: 'preflight',
    crew_id: 'official.short-video-mux',
    summary: 'runtime_ready static ≠ video_processor dependency health; hard mux must fail closed',
    red_test: 'worker/src/crew-lifecycle/lifecycle-structural.test.ts',
    fixed: true,
    reproducer: 'video_hard_unhealthy',
    expected_pre_fix_failure: 'static ready treated as healthy',
  },
  {
    id: 'inc-seedream-missing-size-pass',
    class: 'preflight',
    failure_class: 'preflight',
    summary: 'Seedream missing size audited as PASS',
    red_test: 'worker/src/crew-lifecycle/review-gaps.red.test.ts',
    fixed: true,
    reproducer: 'seedream_missing_size',
    expected_pre_fix_failure: 'ok:true no size provided',
  },
  {
    id: 'inc-riverflow-negative-prompt',
    class: 'provider',
    failure_class: 'provider',
    summary: 'Riverflow could send negativePrompt',
    red_test: 'worker/src/crew-lifecycle/review-gaps.red.test.ts',
    fixed: true,
    reproducer: 'riverflow_negative_prompt',
    expected_pre_fix_failure: 'submit path accepted negativePrompt',
  },
  {
    id: 'inc-scaffold-traversal',
    class: 'contract',
    failure_class: 'contract',
    summary: 'scaffold accepted path traversal ids',
    red_test: 'worker/src/crew-lifecycle/review-gaps.red.test.ts',
    fixed: true,
    reproducer: 'scaffold_traversal',
    expected_pre_fix_failure: 'scaffold wrote outside roots',
  },
];
