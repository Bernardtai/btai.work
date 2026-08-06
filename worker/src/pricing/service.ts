import { roundCredits2 } from '../catalog/credit-rate';
import type { CatalogDocument, CatalogRateCard } from '../catalog/document-types';
import { loadSeedCatalog } from '../catalog/seed';

export interface QuoteLineItem {
  label: string;
  credits: number;
}

export interface FrozenRateCardBlock {
  rate_card_id: string;
  unit: string | null;
  unit_block_size: number;
  credits_per_unit_block: number;
  max_units: number;
  ceiling_credits: number;
}

export interface FrozenProviderBinding {
  provider: string;
  provider_model_id: string;
  priority?: number;
  [key: string]: unknown;
}

export interface SnowBillableStep {
  step_key: string;
  label: string;
  model_route: string;
  rate_cards: FrozenRateCardBlock[];
  ceiling_credits: number;
  /** Allowed provider bindings frozen at Quote time (internal step). */
  allowed_bindings: FrozenProviderBinding[];
  /**
   * Optional skill.video.process audio_asset_ref (R2 key), frozen from catalog
   * internal_step — e.g. platform/snow/music.mp3 for snow sample.
   */
  audio_asset_ref?: string | null;
}

/** Server-only Quote/Task execution authority (never returned to clients). */
export interface ExecutionSnapshotCrewStep {
  step_order: number;
  worker_id: string;
  legacy_worker_id: string | null;
  model_route: string | null;
  runware_model_id: string | null;
  capability: string;
  kind: string | null;
  logical_model_id: string | null;
  allowed_bindings: FrozenProviderBinding[];
  /** Pre-quote geo remap metadata (enforce); frozen into snapshot for transparency. */
  remapped_from?: string;
  remapped_to?: string;
  requires_requote?: boolean;
}

export interface ExecutionSnapshot {
  catalog_version: string;
  crew_id: string;
  pricing: 'r-card';
  provider: string;
  frozen_at: string;
  estimated_credits: number;
  max_reserved_credits: number;
  /** Crew-level TaskStep plan — execute from this, not live crew_versions. */
  crew_steps: ExecutionSnapshotCrewStep[];
  /** Snow P-full billable internal steps with frozen rate cards. */
  snow_billable_steps: SnowBillableStep[];
  /** Top-level worker bindings (animator) allowed at Quote time. */
  allowed_bindings: FrozenProviderBinding[];
  /** Set after hash; persisted on quote row. */
  snapshot_hash?: string;
}

export interface QuoteComputation {
  estimated_credits: number;
  max_reserved_credits: number;
  line_items: QuoteLineItem[];
  route_snapshot: Record<string, unknown>;
  /** Typed snow snapshot when source is snow crew; otherwise undefined. */
  execution_snapshot?: ExecutionSnapshot;
}

const PDF_SECTION_CAP = 8;
/** Social Post Pack: captions + capped image set (Quote ceiling). */
const SOCIAL_POST_IMAGE_CAP = 3;
const SOCIAL_POST_CREW_ID = 'official.social-post-pack';
const PHOTO_RESTYLE_CREW_ID = 'official.photo-restyle-size-pack';
const PHOTO_RESTYLE_SIZE_CAP = 3;
/** PDF-primary illustrated finalize (not Editable Proposal DOCX). */
const ILLUSTRATED_PDF_IMAGE_CAP = 2;
const ILLUSTRATED_PDF_CREW_ID = 'official.structured-illustrated-pdf';
const WALLPAPER_OUTPAINT_CREW_ID = 'official.mobile-wallpaper-outpaint';
const WALLPAPER_SIZE_CAP = 2;
const QA_BRIEF_CREW_ID = 'official.qa-polished-brief-pack';
const BRAND_VISUAL_CREW_ID = 'official.brand-visual-draft';
const BRAND_VISUAL_SIZE_CAP = 3;
const KNOWLEDGE_BRIEF_CREW_ID = 'official.research-brief';
const DOCUMENT_INTELLIGENCE_CREW_ID = 'official.document-intelligence';
const SHORT_VIDEO_MUX_CREW_ID = 'official.short-video-mux';
const SNOW_WORKER_ID = 'animator.mid.seedance-2.0-fast';
const SNOW_CREW_ID = 'official.snow-scene-short';
const PROPOSAL_CREW_ID = 'official.structured-pdf-studio';
const IDEA_CREW_ID = 'official.idea-to-video-concept';

function rateCardCredits(
  catalog: CatalogLike,
  rateCardId: string,
  units: number,
): number {
  const card = catalog.rate_cards?.[rateCardId];
  if (!card) {
    throw new Error(`QUOTE_RATE_MISSING:${rateCardId}`);
  }
  return Math.round(creditsForUnits(card, units));
}

function freezeCrewSteps(
  catalog: CatalogLike,
  steps: Array<{ worker_id: string; model_route?: string | null; legacy_worker_id?: string | null }>,
): ExecutionSnapshotCrewStep[] {
  return steps.map((step, index) => {
    const worker = catalog.workers?.find((w) => w.id === step.worker_id) as
      | { legacy_ids?: string[]; logical_model_id?: string | null; bindings?: unknown[] }
      | undefined;
    const routeKey = step.model_route ?? null;
    const route = routeKey ? catalog.model_routes[routeKey] : undefined;
    const bindings = freezeBindings(
      (worker?.bindings as unknown[]) ?? (route?.bindings as unknown[]) ?? [],
    );
    const legacy =
      step.legacy_worker_id ??
      (Array.isArray(worker?.legacy_ids) && typeof worker.legacy_ids[0] === 'string'
        ? worker.legacy_ids[0]
        : null);
    return {
      step_order: index + 1,
      worker_id: step.worker_id,
      legacy_worker_id: legacy,
      model_route: routeKey,
      runware_model_id: primaryModelId(route) ?? bindings[0]?.provider_model_id ?? null,
      capability: String(route?.capability ?? route?.kind ?? 'utility'),
      kind: route?.kind ?? null,
      logical_model_id: route?.logical_model_id ?? worker?.logical_model_id ?? null,
      allowed_bindings: bindings,
    };
  });
}

function buildOfficialCatalogExecutionSnapshot(
  catalog: CatalogLike,
  crewId: string,
  steps: Array<{ worker_id: string; model_route?: string | null; legacy_worker_id?: string | null }>,
  estimated: number,
  maxReserved: number,
  stepPlans?: Array<{
    step_order: number;
    worker_id: string;
    reads: string[];
    writes: string[];
  }>,
): ExecutionSnapshot & { execution_kind: 'catalog_steps'; step_plans?: unknown[] } {
  const crew_steps = freezeCrewSteps(catalog, steps);
  return {
    catalog_version: catalog.catalog_version,
    crew_id: crewId,
    pricing: 'r-card',
    provider: 'catalog',
    frozen_at: new Date().toISOString(),
    estimated_credits: estimated,
    max_reserved_credits: maxReserved,
    execution_kind: 'catalog_steps',
    crew_steps,
    snow_billable_steps: [],
    allowed_bindings: [],
    ...(stepPlans ? { step_plans: stepPlans } : {}),
  };
}

type CatalogLike = CatalogDocument & {
  model_routes: Record<
    string,
    {
      runware_model_id?: string | null;
      capability?: string;
      kind?: string;
      logical_model_id?: string | null;
      rate_card_ids?: string[];
      bindings?: Array<{ provider_model_id?: string }>;
    }
  >;
};

type InternalStep = {
  step_key?: string;
  label?: string;
  model_route?: string;
  rate_card_ids?: string[];
  max_units?: number | Record<string, number>;
  bindings?: unknown[];
  [key: string]: unknown;
};

function resolveCatalog(catalog?: CatalogDocument): CatalogLike {
  return (catalog ?? loadSeedCatalog()) as CatalogLike;
}

function primaryModelId(route: {
  runware_model_id?: string | null;
  bindings?: Array<{ provider_model_id?: string }>;
} | undefined): string | null {
  if (!route) return null;
  return route.runware_model_id ?? route.bindings?.[0]?.provider_model_id ?? null;
}

function buildRouteSnapshot(
  catalog: CatalogLike,
  crewId: string,
  steps: Array<{ worker_id: string; model_route?: string | null }>,
): Record<string, unknown> {
  const routes: Record<string, unknown> = {};

  for (const step of steps) {
    const routeKey = step.model_route ?? 'tool.local';
    const route = catalog.model_routes[routeKey];
    routes[step.worker_id] = {
      model_route: routeKey,
      runware_model_id: primaryModelId(route),
      capability: route?.capability ?? 'utility',
      kind: route?.kind ?? null,
      logical_model_id: route?.logical_model_id ?? null,
    };
  }

  return {
    crew_id: crewId,
    catalog_version: catalog.catalog_version,
    provider: 'runware',
    frozen_at: new Date().toISOString(),
    steps: routes,
  };
}

function resolveMaxUnits(
  maxUnits: number | Record<string, number> | undefined,
  rateCardId: string,
): number | null {
  if (typeof maxUnits === 'number' && Number.isFinite(maxUnits)) {
    return maxUnits;
  }
  if (maxUnits && typeof maxUnits === 'object') {
    const value = maxUnits[rateCardId];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
  }
  return null;
}

function creditsForUnits(card: CatalogRateCard, units: number): number {
  const block = Number(card.unit_block_size) || 1;
  const rate = Number(card.credits_per_unit_block);
  if (!Number.isFinite(rate)) {
    throw new Error('QUOTE_RATE_INVALID');
  }
  // Legal 0 stays 0 — do not Math.max(1, …).
  return (units / block) * rate;
}

function resolveStepRateCardIds(
  catalog: CatalogLike,
  step: InternalStep,
): string[] {
  if (Array.isArray(step.rate_card_ids) && step.rate_card_ids.length > 0) {
    return step.rate_card_ids;
  }
  const routeKey = step.model_route;
  if (routeKey && catalog.model_routes[routeKey]?.rate_card_ids?.length) {
    return [...catalog.model_routes[routeKey]!.rate_card_ids!];
  }
  return [];
}

/** Freeze billable snow internal steps from catalog rate cards + max_units. */
export function buildSnowBillableSteps(catalog?: CatalogDocument): SnowBillableStep[] {
  const doc = resolveCatalog(catalog);
  const worker = doc.workers?.find((w) => w.id === SNOW_WORKER_ID) as
    | (Record<string, unknown> & { internal_steps?: InternalStep[] })
    | undefined;
  if (!worker) {
    throw new Error('QUOTE_SNOW_WORKER_MISSING');
  }

  const internalSteps = worker.internal_steps;
  if (!Array.isArray(internalSteps) || internalSteps.length === 0) {
    throw new Error('QUOTE_SNOW_STEPS_MISSING');
  }

  const rateCards = doc.rate_cards ?? {};
  const billable: SnowBillableStep[] = [];

  for (const step of internalSteps) {
    const stepKey = String(step.step_key ?? '');
    const label = String(step.label ?? stepKey);
    const modelRoute = String(step.model_route ?? '');
    const rateCardIds = resolveStepRateCardIds(doc, step);
    if (rateCardIds.length === 0) {
      throw new Error(`QUOTE_SNOW_RATE_BINDING_MISSING:${stepKey || label}`);
    }

    const frozenCards: FrozenRateCardBlock[] = [];
    let stepCeiling = 0;

    for (const rateCardId of rateCardIds) {
      const card = rateCards[rateCardId];
      if (!card) {
        throw new Error(`QUOTE_RATE_CARD_MISSING:${rateCardId}`);
      }
      const maxUnits = resolveMaxUnits(step.max_units, rateCardId);
      if (maxUnits == null || maxUnits < 0) {
        throw new Error(`QUOTE_MAX_UNITS_MISSING:${stepKey}:${rateCardId}`);
      }
      const ceiling = creditsForUnits(card, maxUnits);
      frozenCards.push({
        rate_card_id: rateCardId,
        unit: typeof card.unit === 'string' ? card.unit : null,
        unit_block_size: Number(card.unit_block_size) || 1,
        credits_per_unit_block: Number(card.credits_per_unit_block) || 0,
        max_units: maxUnits,
        ceiling_credits: roundCredits2(ceiling),
      });
      stepCeiling += ceiling;
    }

    const stepBindings = freezeBindings(step.bindings);
    const audioAssetRef =
      typeof step.audio_asset_ref === 'string' && step.audio_asset_ref.length > 0
        ? step.audio_asset_ref
        : null;

    billable.push({
      step_key: stepKey,
      label,
      model_route: modelRoute,
      rate_cards: frozenCards,
      ceiling_credits: roundCredits2(stepCeiling),
      allowed_bindings: stepBindings,
      ...(audioAssetRef ? { audio_asset_ref: audioAssetRef } : {}),
    });
  }

  return billable;
}

function freezeBindings(raw: unknown): FrozenProviderBinding[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry) => {
      if (!entry || typeof entry !== 'object') return null;
      const binding = entry as Record<string, unknown>;
      const provider = typeof binding.provider === 'string' ? binding.provider : null;
      const providerModelId =
        typeof binding.provider_model_id === 'string' ? binding.provider_model_id : null;
      if (!provider || !providerModelId) return null;
      return {
        ...binding,
        provider,
        provider_model_id: providerModelId,
        priority: typeof binding.priority === 'number' ? binding.priority : undefined,
      } as FrozenProviderBinding;
    })
    .filter((entry): entry is FrozenProviderBinding => entry != null);
}

function buildSnowCrewSteps(doc: CatalogLike): ExecutionSnapshotCrewStep[] {
  const crew = doc.crews?.find((entry) => entry.id === SNOW_CREW_ID);
  const rawSteps =
    crew?.steps && crew.steps.length > 0
      ? crew.steps
      : [{ step_order: 1, worker_id: SNOW_WORKER_ID }];

  return rawSteps.map((step) => {
    const workerId = String(step.worker_id);
    const worker = doc.workers?.find((entry) => entry.id === workerId) as
      | (CatalogLike['workers'][number] & {
          legacy_ids?: string[];
          bindings?: unknown[];
        })
      | undefined;
    const routeKey = String(worker?.model_route ?? step.model_route ?? 'lm.seedance-2.0-fast');
    const route = doc.model_routes[routeKey];
    const legacy =
      Array.isArray(worker?.legacy_ids) && typeof worker.legacy_ids[0] === 'string'
        ? worker.legacy_ids[0]
        : null;

    return {
      step_order: Number(step.step_order) || 1,
      worker_id: workerId,
      legacy_worker_id: legacy,
      model_route: routeKey,
      runware_model_id: primaryModelId(route),
      capability: String(route?.capability ?? 'utility'),
      kind: route?.kind != null ? String(route.kind) : null,
      logical_model_id:
        route?.logical_model_id != null
          ? String(route.logical_model_id)
          : worker?.logical_model_id != null
            ? String(worker.logical_model_id)
            : null,
      allowed_bindings: freezeBindings(worker?.bindings),
    };
  });
}

/** Parse + validate a persisted snow execution snapshot (fail-closed). */
export function parseSnowExecutionSnapshot(
  raw: unknown,
): ExecutionSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const snap = raw as Record<string, unknown>;
  if (typeof snap.catalog_version !== 'string' || !snap.catalog_version) return null;
  if (snap.crew_id !== SNOW_CREW_ID) return null;
  if (!Array.isArray(snap.crew_steps) || snap.crew_steps.length === 0) return null;
  if (!Array.isArray(snap.snow_billable_steps) || snap.snow_billable_steps.length === 0) {
    return null;
  }
  if (typeof snap.max_reserved_credits !== 'number' || !Number.isFinite(snap.max_reserved_credits)) {
    return null;
  }
  return snap as unknown as ExecutionSnapshot;
}

export function sumSnowCeilingCredits(steps: SnowBillableStep[]): number {
  return Math.round(
    roundCredits2(steps.reduce((sum, step) => sum + step.ceiling_credits, 0)),
  );
}

/**
 * Capture from frozen R-card snapshot × usage (≤ ceiling).
 * Missing usage units fall back to frozen max_units (black-box mock / incomplete P-full).
 */
export function computeSnowCaptureCredits(
  billableSteps: SnowBillableStep[],
  usage: {
    input_tokens?: number;
    output_tokens?: number;
    duration_seconds?: number;
    image_count?: number;
    job_count?: number;
  } = {},
  ceilingCredits?: number,
): number {
  let total = 0;

  for (const step of billableSteps) {
    for (const card of step.rate_cards) {
      const units = resolveUsageUnits(step, card, usage) ?? card.max_units;
      const block = card.unit_block_size || 1;
      total += (units / block) * card.credits_per_unit_block;
    }
  }

  const rounded = Math.round(roundCredits2(total));
  if (typeof ceilingCredits === 'number' && Number.isFinite(ceilingCredits)) {
    return Math.min(ceilingCredits, Math.max(0, rounded));
  }
  return Math.max(0, rounded);
}

function resolveUsageUnits(
  step: SnowBillableStep,
  card: FrozenRateCardBlock,
  usage: {
    input_tokens?: number;
    output_tokens?: number;
    duration_seconds?: number;
    image_count?: number;
    job_count?: number;
  },
): number | null {
  const id = card.rate_card_id;
  const unit = card.unit;

  if (id.includes('.input') || (unit === 'token' && id.includes('input'))) {
    return typeof usage.input_tokens === 'number' ? usage.input_tokens : null;
  }
  if (id.includes('.output') || (unit === 'token' && id.includes('output'))) {
    return typeof usage.output_tokens === 'number' ? usage.output_tokens : null;
  }
  if (unit === 'second' || id.includes('per_second')) {
    return typeof usage.duration_seconds === 'number' ? usage.duration_seconds : null;
  }
  if (unit === 'image' || id.includes('per_image')) {
    return typeof usage.image_count === 'number' ? usage.image_count : null;
  }
  if (unit === 'job' || id.includes('per_job')) {
    return typeof usage.job_count === 'number' ? usage.job_count : null;
  }
  if (step.step_key === 'i2v_render' && typeof usage.duration_seconds === 'number') {
    return usage.duration_seconds;
  }
  if (step.step_key === 'end_scene_image' && typeof usage.image_count === 'number') {
    return usage.image_count;
  }
  if (step.step_key === 'audio_mux' && typeof usage.job_count === 'number') {
    return usage.job_count;
  }
  return null;
}

export function computeSnowQuote(catalog?: CatalogDocument): QuoteComputation {
  const doc = resolveCatalog(catalog);
  const billableSteps = buildSnowBillableSteps(doc);
  const maxReserved = sumSnowCeilingCredits(billableSteps);
  // Fixed 5s P-full pipeline: estimated = R-card ceiling (Capture may be ≤ via usage).
  const estimated = maxReserved;

  const line_items: QuoteLineItem[] = billableSteps.map((step) => ({
    label: step.label,
    credits: Math.round(step.ceiling_credits),
  }));

  const worker = doc.workers?.find((w) => w.id === SNOW_WORKER_ID) as
    | { bindings?: unknown[] }
    | undefined;
  const crewSteps = buildSnowCrewSteps(doc);
  const allowedBindings = freezeBindings(worker?.bindings);

  const execution_snapshot: ExecutionSnapshot = {
    catalog_version: doc.catalog_version,
    crew_id: SNOW_CREW_ID,
    pricing: 'r-card',
    provider: 'runware',
    frozen_at: new Date().toISOString(),
    estimated_credits: estimated,
    max_reserved_credits: maxReserved,
    crew_steps: crewSteps,
    snow_billable_steps: billableSteps,
    allowed_bindings: allowedBindings,
  };

  return {
    estimated_credits: estimated,
    max_reserved_credits: maxReserved,
    line_items,
    execution_snapshot,
    route_snapshot: execution_snapshot as unknown as Record<string, unknown>,
  };
}

export function estimateWriterCredits(text: string): number {
  const charCount = text.trim().length;
  const tokenThousands = Math.max(1, Math.ceil(charCount / 4 / 1000));
  const inputCredits = tokenThousands * 100;
  const outputCredits = tokenThousands * 210;
  return Math.max(500, inputCredits + outputCredits);
}

/** Quality Inspector reserve using junior text rate cards (validation pass). */
export function estimateQiCredits(text: string, catalog?: CatalogDocument): number {
  const doc = resolveCatalog(catalog);
  const charCount = Math.max(text.trim().length, 800);
  const tokenThousands = Math.max(1, Math.ceil(charCount / 4 / 1000));
  const input = rateCardCredits(doc, 'text.junior.input', tokenThousands * 1000);
  const output = rateCardCredits(doc, 'text.junior.output', tokenThousands * 1000);
  return Math.max(300, input + output);
}

export function computePdfQuote(
  input: { text?: string; preserve_mode?: boolean },
  catalog?: CatalogDocument,
): QuoteComputation {
  const doc = resolveCatalog(catalog);
  const text = input.text ?? '';
  const writerCredits = input.preserve_mode ? 0 : estimateWriterCredits(text);
  const sectionEstimate = Math.min(
    PDF_SECTION_CAP,
    Math.max(1, Math.ceil(text.trim().length / 1200)),
  );
  const perImage = rateCardCredits(doc, 'image.junior.per_image', 1);
  const assembleCredits = rateCardCredits(doc, 'tool.document_assemble.per_job', 1);
  const illustrationCredits = sectionEstimate * perImage;
  const estimated = writerCredits + illustrationCredits + assembleCredits;
  const maxReserved = writerCredits + PDF_SECTION_CAP * perImage + assembleCredits;

  const line_items: QuoteLineItem[] = [];
  if (writerCredits > 0) {
    line_items.push({ label: '作家（提案文案）', credits: writerCredits });
  } else if (input.preserve_mode) {
    line_items.push({ label: '作家（保留模式）', credits: 0 });
  }
  line_items.push({
    label: `插圖預留（最多 ${PDF_SECTION_CAP} sections）`,
    credits: PDF_SECTION_CAP * perImage,
  });
  line_items.push({
    label: '文件組裝（可編輯 DOCX）',
    credits: assembleCredits,
  });

  const steps = [
    {
      worker_id: 'writer.mid.gemini-3.5-flash-lite',
      model_route: 'lm.gemini-3.5-flash-lite',
      legacy_worker_id: 'writer.standard',
    },
    {
      worker_id: 'graphic_designer.junior.seedream-5.0-lite',
      model_route: 'lm.seedream-5.0-lite',
      legacy_worker_id: 'graphic_designer.standard',
    },
    {
      worker_id: 'document_assembler.utility.local',
      model_route: 'tool.document_assembler',
      legacy_worker_id: 'format_converter.utility',
    },
  ];
  const execution_snapshot = buildOfficialCatalogExecutionSnapshot(
    doc,
    PROPOSAL_CREW_ID,
    steps,
    estimated,
    maxReserved,
    [
      {
        step_order: 1,
        worker_id: steps[0]!.worker_id,
        reads: ['user_input'],
        writes: ['outline.md'],
      },
      {
        step_order: 2,
        worker_id: steps[1]!.worker_id,
        reads: ['outline.md'],
        writes: ['illus-1.png'],
      },
      {
        step_order: 3,
        worker_id: steps[2]!.worker_id,
        reads: ['outline.md', 'illus-1.png'],
        writes: ['proposal.docx'],
      },
    ],
  );

  return {
    estimated_credits: estimated,
    max_reserved_credits: maxReserved,
    line_items,
    route_snapshot: execution_snapshot as unknown as Record<string, unknown>,
    execution_snapshot: execution_snapshot as unknown as ExecutionSnapshot,
  };
}

/**
 * Structured Illustrated PDF Studio Quote (PDF-primary; ≠ Editable Proposal).
 * Writer + up to ILLUSTRATED_PDF_IMAGE_CAP Seedream images + local assemble.
 * createQuote still requires Catalog executable:true; math helpers work for prep.
 */
export function computeIllustratedPdfQuote(
  input: { text?: string } = {},
  catalog?: CatalogDocument,
): QuoteComputation {
  const doc = resolveCatalog(catalog);
  const writerCredits = estimateWriterCredits(input.text || 'illustrated pdf brief');
  const perImage = rateCardCredits(doc, 'image.junior.per_image', 1);
  const assembleCredits = rateCardCredits(doc, 'tool.document_assemble.per_job', 1);
  const imageCredits = ILLUSTRATED_PDF_IMAGE_CAP * perImage;
  const estimated = writerCredits + imageCredits + assembleCredits;
  const maxReserved = writerCredits + ILLUSTRATED_PDF_IMAGE_CAP * perImage + assembleCredits;

  const line_items: QuoteLineItem[] = [
    { label: '作家（插圖 PDF 文案）', credits: writerCredits },
    {
      label: `插圖預留（最多 ${ILLUSTRATED_PDF_IMAGE_CAP} 張）`,
      credits: ILLUSTRATED_PDF_IMAGE_CAP * perImage,
    },
    { label: '文件組裝（PDF 定稿嵌入）', credits: assembleCredits },
  ];

  const steps = [
    {
      worker_id: 'writer.mid.gemini-3.5-flash-lite',
      model_route: 'lm.gemini-3.5-flash-lite',
      legacy_worker_id: 'writer.standard',
    },
    {
      worker_id: 'graphic_designer.junior.seedream-5.0-lite',
      model_route: 'lm.seedream-5.0-lite',
      legacy_worker_id: 'graphic_designer.standard',
    },
    {
      worker_id: 'document_assembler.utility.local',
      model_route: 'tool.document_assembler',
      legacy_worker_id: 'format_converter.utility',
    },
  ];
  const execution_snapshot = buildOfficialCatalogExecutionSnapshot(
    doc,
    ILLUSTRATED_PDF_CREW_ID,
    steps,
    estimated,
    maxReserved,
    [
      {
        step_order: 1,
        worker_id: steps[0]!.worker_id,
        reads: ['user_input'],
        writes: ['outline.md'],
      },
      {
        step_order: 2,
        worker_id: steps[1]!.worker_id,
        reads: ['outline.md'],
        writes: ['illus-1.png', 'illus-2.png'],
      },
      {
        step_order: 3,
        worker_id: steps[2]!.worker_id,
        reads: ['outline.md', 'illus-1.png', 'illus-2.png'],
        writes: ['output.pdf'],
      },
    ],
  );

  return {
    estimated_credits: estimated,
    max_reserved_credits: maxReserved,
    line_items,
    route_snapshot: execution_snapshot as unknown as Record<string, unknown>,
    execution_snapshot: execution_snapshot as unknown as ExecutionSnapshot,
  };
}

/**
 * Social Post Pack Quote (Launch Standard / Markets after ADR-0011 gates).
 * Writer captions + up to SOCIAL_POST_IMAGE_CAP designer images (1024×1024).
 * createQuote still requires Catalog executable:true; math helpers work for prep.
 */
export function computeSocialPostQuote(
  input: { text?: string } = {},
  catalog?: CatalogDocument,
): QuoteComputation {
  const doc = resolveCatalog(catalog);
  const writerCredits = estimateWriterCredits(input.text || 'social captions');
  const perImage = rateCardCredits(doc, 'image.junior.per_image', 1);
  const imageCredits = SOCIAL_POST_IMAGE_CAP * perImage;
  const estimated = writerCredits + imageCredits;
  const maxReserved = writerCredits + SOCIAL_POST_IMAGE_CAP * perImage;

  const line_items: QuoteLineItem[] = [
    { label: '作家（貼文文案）', credits: writerCredits },
    {
      label: `配圖預留（最多 ${SOCIAL_POST_IMAGE_CAP} 張）`,
      credits: SOCIAL_POST_IMAGE_CAP * perImage,
    },
  ];

  const steps = [
    {
      worker_id: 'writer.mid.gemini-3.5-flash-lite',
      model_route: 'lm.gemini-3.5-flash-lite',
      legacy_worker_id: 'writer.standard',
    },
    {
      worker_id: 'graphic_designer.junior.seedream-5.0-lite',
      model_route: 'lm.seedream-5.0-lite',
      legacy_worker_id: 'graphic_designer.standard',
    },
  ];
  const execution_snapshot = buildOfficialCatalogExecutionSnapshot(
    doc,
    SOCIAL_POST_CREW_ID,
    steps,
    estimated,
    maxReserved,
    [
      {
        step_order: 1,
        worker_id: steps[0]!.worker_id,
        reads: ['user_input'],
        writes: ['captions.md'],
      },
      {
        step_order: 2,
        worker_id: steps[1]!.worker_id,
        reads: ['captions.md'],
        writes: ['post-1.png', 'post-2.png', 'post-3.png'],
      },
    ],
  );

  return {
    estimated_credits: estimated,
    max_reserved_credits: maxReserved,
    line_items,
    route_snapshot: execution_snapshot as unknown as Record<string, unknown>,
    execution_snapshot: execution_snapshot as unknown as ExecutionSnapshot,
  };
}

/**
 * Photo Restyle → Size Pack Quote.
 * 1× image.mid I2I + PHOTO_RESTYLE_SIZE_CAP local convert jobs.
 */
export function computePhotoRestyleQuote(
  _input: { text?: string; asset_ids?: string[] } = {},
  catalog?: CatalogDocument,
): QuoteComputation {
  const doc = resolveCatalog(catalog);
  const restyleCredits = rateCardCredits(doc, 'image.mid.per_image', 1);
  const convertCredits = rateCardCredits(
    doc,
    'tool.image_convert.per_job',
    PHOTO_RESTYLE_SIZE_CAP,
  );
  const estimated = restyleCredits + convertCredits;
  const maxReserved = estimated;

  const line_items: QuoteLineItem[] = [
    { label: '影像編輯（風格重繪）', credits: restyleCredits },
    {
      label: `尺寸包轉檔（${PHOTO_RESTYLE_SIZE_CAP} 個尺寸）`,
      credits: convertCredits,
    },
  ];

  const steps = [
    {
      worker_id: 'image_editor.mid.riverflow-2.0-fast',
      model_route: 'lm.riverflow-2.0-fast',
      legacy_worker_id: 'image_editor.standard',
    },
    {
      worker_id: 'image_converter.utility.local',
      model_route: 'tool.image_converter',
      legacy_worker_id: 'image_converter.utility.local',
    },
  ];
  const execution_snapshot = buildOfficialCatalogExecutionSnapshot(
    doc,
    PHOTO_RESTYLE_CREW_ID,
    steps,
    estimated,
    maxReserved,
    [
      {
        step_order: 1,
        worker_id: steps[0]!.worker_id,
        reads: ['user_photo'],
        writes: ['restyle.png'],
      },
      {
        step_order: 2,
        worker_id: steps[1]!.worker_id,
        reads: ['restyle.png'],
        writes: [
          'size-1080x1080.png',
          'size-1080x1350.png',
          'size-1920x1080.png',
        ],
      },
    ],
  );

  return {
    estimated_credits: estimated,
    max_reserved_credits: maxReserved,
    line_items,
    route_snapshot: execution_snapshot as unknown as Record<string, unknown>,
    execution_snapshot: execution_snapshot as unknown as ExecutionSnapshot,
  };
}

/**
 * Mobile Wallpaper + Outpaint Set Quote.
 * 1× image.junior T2I + 1× image.outpaint (FLUX) + WALLPAPER_SIZE_CAP local convert.
 */
export function computeWallpaperOutpaintQuote(
  _input: { text?: string } = {},
  catalog?: CatalogDocument,
): QuoteComputation {
  const doc = resolveCatalog(catalog);
  const wallpaperCredits = rateCardCredits(doc, 'image.junior.per_image', 1);
  const outpaintCredits = rateCardCredits(doc, 'image.outpaint.per_image', 1);
  const convertCredits = rateCardCredits(doc, 'tool.image_convert.per_job', WALLPAPER_SIZE_CAP);
  const estimated = wallpaperCredits + outpaintCredits + convertCredits;
  const maxReserved = estimated;

  const line_items: QuoteLineItem[] = [
    { label: '平面設計（壁紙主題）', credits: wallpaperCredits },
    { label: '影像外擴（手機直式）', credits: outpaintCredits },
    {
      label: `尺寸包轉檔（${WALLPAPER_SIZE_CAP} 個尺寸）`,
      credits: convertCredits,
    },
  ];

  const steps = [
    {
      worker_id: 'graphic_designer.junior.seedream-5.0-lite',
      model_route: 'lm.seedream-5.0-lite',
      legacy_worker_id: 'graphic_designer.standard',
    },
    {
      worker_id: 'image_extender.utility.runware',
      model_route: 'lm.flux-outpainting',
      legacy_worker_id: 'image_extender.utility.runware',
    },
    {
      worker_id: 'image_converter.utility.local',
      model_route: 'tool.image_converter',
      legacy_worker_id: 'image_converter.utility.local',
    },
  ];
  const execution_snapshot = buildOfficialCatalogExecutionSnapshot(
    doc,
    WALLPAPER_OUTPAINT_CREW_ID,
    steps,
    estimated,
    maxReserved,
    [
      {
        step_order: 1,
        worker_id: steps[0]!.worker_id,
        reads: ['user_input'],
        writes: ['wallpaper.png'],
      },
      {
        step_order: 2,
        worker_id: steps[1]!.worker_id,
        reads: ['wallpaper.png'],
        writes: ['outpaint.png'],
      },
      {
        step_order: 3,
        worker_id: steps[2]!.worker_id,
        reads: ['outpaint.png'],
        writes: ['size-1080x1920.png', 'size-720x1280.png'],
      },
    ],
  );

  return {
    estimated_credits: estimated,
    max_reserved_credits: maxReserved,
    line_items,
    route_snapshot: execution_snapshot as unknown as Record<string, unknown>,
    execution_snapshot: execution_snapshot as unknown as ExecutionSnapshot,
  };
}

/**
 * QA-Polished Brief Pack Quote.
 * Writer draft + QI checklist (junior text) + local DOCX assemble.
 */
export function computeQaBriefQuote(
  input: { text?: string } = {},
  catalog?: CatalogDocument,
): QuoteComputation {
  const doc = resolveCatalog(catalog);
  const text = input.text || 'qa polished brief draft';
  const writerCredits = estimateWriterCredits(text);
  // QI reads writer draft — reserve slightly longer body than user input alone.
  const qiCredits = estimateQiCredits(`${text}\n${'x'.repeat(1200)}`, doc);
  const assembleCredits = rateCardCredits(doc, 'tool.document_assemble.per_job', 1);
  const estimated = writerCredits + qiCredits + assembleCredits;
  const maxReserved = estimated;

  const line_items: QuoteLineItem[] = [
    { label: '作家（Brief 草稿）', credits: writerCredits },
    { label: '質檢（Checklist 審查）', credits: qiCredits },
    { label: '文件組裝（DOCX 包）', credits: assembleCredits },
  ];

  const steps = [
    {
      worker_id: 'writer.mid.gemini-3.5-flash-lite',
      model_route: 'lm.gemini-3.5-flash-lite',
      legacy_worker_id: 'writer.standard',
    },
    {
      worker_id: 'quality_inspector.junior.deepseek-v4-flash',
      model_route: 'lm.deepseek-v4-flash',
      legacy_worker_id: 'quality_inspector.standard',
    },
    {
      worker_id: 'document_assembler.utility.local',
      model_route: 'tool.document_assembler',
      legacy_worker_id: 'format_converter.utility',
    },
  ];
  const execution_snapshot = buildOfficialCatalogExecutionSnapshot(
    doc,
    QA_BRIEF_CREW_ID,
    steps,
    estimated,
    maxReserved,
    [
      {
        step_order: 1,
        worker_id: steps[0]!.worker_id,
        reads: ['user_input'],
        writes: ['draft-brief.md'],
      },
      {
        step_order: 2,
        worker_id: steps[1]!.worker_id,
        reads: ['draft-brief.md'],
        writes: ['qa-checklist.md'],
      },
      {
        step_order: 3,
        worker_id: steps[2]!.worker_id,
        reads: ['draft-brief.md', 'qa-checklist.md'],
        writes: ['brief.docx'],
      },
    ],
  );

  return {
    estimated_credits: estimated,
    max_reserved_credits: maxReserved,
    line_items,
    route_snapshot: execution_snapshot as unknown as Record<string, unknown>,
    execution_snapshot: execution_snapshot as unknown as ExecutionSnapshot,
  };
}

/**
 * Brand Visual Draft Quote.
 * Writer direction + 1× Seedream key visual + BRAND_VISUAL_SIZE_CAP local convert jobs.
 */
export function computeBrandVisualQuote(
  input: { text?: string } = {},
  catalog?: CatalogDocument,
): QuoteComputation {
  const doc = resolveCatalog(catalog);
  const writerCredits = estimateWriterCredits(input.text || 'brand visual draft');
  const imageCredits = rateCardCredits(doc, 'image.junior.per_image', 1);
  const convertCredits = rateCardCredits(
    doc,
    'tool.image_convert.per_job',
    BRAND_VISUAL_SIZE_CAP,
  );
  const estimated = writerCredits + imageCredits + convertCredits;
  const maxReserved = estimated;

  const line_items: QuoteLineItem[] = [
    { label: '作家（視覺方向草稿）', credits: writerCredits },
    { label: '設計師（Key visual）', credits: imageCredits },
    {
      label: `尺寸包轉檔（${BRAND_VISUAL_SIZE_CAP} 個尺寸）`,
      credits: convertCredits,
    },
  ];

  const steps = [
    {
      worker_id: 'writer.mid.gemini-3.5-flash-lite',
      model_route: 'lm.gemini-3.5-flash-lite',
      legacy_worker_id: 'writer.standard',
    },
    {
      worker_id: 'graphic_designer.junior.seedream-5.0-lite',
      model_route: 'lm.seedream-5.0-lite',
      legacy_worker_id: 'graphic_designer.standard',
    },
    {
      worker_id: 'image_converter.utility.local',
      model_route: 'tool.image_converter',
      legacy_worker_id: 'image_converter.utility.local',
    },
  ];
  const execution_snapshot = buildOfficialCatalogExecutionSnapshot(
    doc,
    BRAND_VISUAL_CREW_ID,
    steps,
    estimated,
    maxReserved,
    [
      {
        step_order: 1,
        worker_id: steps[0]!.worker_id,
        reads: ['user_input'],
        writes: ['brand-direction.md'],
      },
      {
        step_order: 2,
        worker_id: steps[1]!.worker_id,
        reads: ['brand-direction.md'],
        writes: ['key-visual.png'],
      },
      {
        step_order: 3,
        worker_id: steps[2]!.worker_id,
        reads: ['key-visual.png'],
        writes: [
          'size-1080x1080.png',
          'size-1080x1920.png',
          'size-1920x1080.png',
        ],
      },
    ],
  );

  return {
    estimated_credits: estimated,
    max_reserved_credits: maxReserved,
    line_items,
    route_snapshot: execution_snapshot as unknown as Record<string, unknown>,
    execution_snapshot: execution_snapshot as unknown as ExecutionSnapshot,
  };
}

/**
 * Honest Knowledge Brief Quote.
 * Junior researcher ledger + writer brief — NOT web_search.per_query (no search tool).
 */
export function computeKnowledgeBriefQuote(
  input: { text?: string } = {},
  catalog?: CatalogDocument,
): QuoteComputation {
  const doc = resolveCatalog(catalog);
  const text = input.text || 'honest knowledge brief topic';
  const researcherCredits = estimateWriterCredits(text);
  // Writer reads user input + ledger — reserve longer body.
  const writerCredits = estimateWriterCredits(`${text}\n${'x'.repeat(1600)}`);
  const estimated = researcherCredits + writerCredits;
  const maxReserved = estimated;

  const line_items: QuoteLineItem[] = [
    { label: '研究員（來源／假設帳本）', credits: researcherCredits },
    { label: '作家（誠實知識簡報）', credits: writerCredits },
  ];

  const steps = [
    {
      worker_id: 'researcher.junior.deepseek-v4-flash',
      model_route: 'lm.deepseek-v4-flash',
      legacy_worker_id: 'researcher.standard',
    },
    {
      worker_id: 'writer.mid.gemini-3.5-flash-lite',
      model_route: 'lm.gemini-3.5-flash-lite',
      legacy_worker_id: 'writer.standard',
    },
  ];
  const execution_snapshot = buildOfficialCatalogExecutionSnapshot(
    doc,
    KNOWLEDGE_BRIEF_CREW_ID,
    steps,
    estimated,
    maxReserved,
    [
      {
        step_order: 1,
        worker_id: steps[0]!.worker_id,
        reads: ['user_input'],
        writes: ['source-assumption-ledger.md'],
      },
      {
        step_order: 2,
        worker_id: steps[1]!.worker_id,
        reads: ['user_input', 'source-assumption-ledger.md'],
        writes: ['brief.md'],
      },
    ],
  );

  return {
    estimated_credits: estimated,
    max_reserved_credits: maxReserved,
    line_items,
    route_snapshot: execution_snapshot as unknown as Record<string, unknown>,
    execution_snapshot: execution_snapshot as unknown as ExecutionSnapshot,
  };
}

export function computeIdeaToVideoQuote(
  input: { text?: string } = {},
  catalog?: CatalogDocument,
): QuoteComputation {
  const doc = resolveCatalog(catalog);
  const text = input.text ?? '';
  const researchCredits = estimateWriterCredits(text || 'idea');
  const writerCredits = estimateWriterCredits(text || 'shot plan');
  const styleFrameCredits = rateCardCredits(doc, 'image.junior.per_image', 1);
  const animatorCredits = rateCardCredits(doc, 'video.mid.per_second', 5);
  const estimated = researchCredits + writerCredits + styleFrameCredits + animatorCredits;
  // Buffer for brief/shot-plan token variance — still R-card based ceilings.
  const maxReserved = estimated + Math.round(styleFrameCredits + animatorCredits * 0.2);

  const steps = [
    {
      worker_id: 'researcher.junior.deepseek-v4-flash',
      model_route: 'lm.deepseek-v4-flash',
    },
    {
      worker_id: 'writer.mid.gemini-3.5-flash-lite',
      model_route: 'lm.gemini-3.5-flash-lite',
      legacy_worker_id: 'writer.standard',
    },
    {
      worker_id: 'graphic_designer.junior.seedream-5.0-lite',
      model_route: 'lm.seedream-5.0-lite',
      legacy_worker_id: 'graphic_designer.standard',
    },
    {
      worker_id: 'animator.mid.seedance-2.0-fast',
      model_route: 'lm.seedance-2.0-fast',
      legacy_worker_id: 'animator.standard',
    },
  ];
  const execution_snapshot = buildOfficialCatalogExecutionSnapshot(
    doc,
    IDEA_CREW_ID,
    steps,
    estimated,
    maxReserved,
    [
      {
        step_order: 1,
        worker_id: steps[0]!.worker_id,
        reads: ['user_input'],
        writes: ['creative-brief.md'],
      },
      {
        step_order: 2,
        worker_id: steps[1]!.worker_id,
        reads: ['creative-brief.md'],
        writes: ['shot-plan.md'],
      },
      {
        step_order: 3,
        worker_id: steps[2]!.worker_id,
        reads: ['shot-plan.md'],
        writes: ['style-frame.png'],
      },
      {
        step_order: 4,
        worker_id: steps[3]!.worker_id,
        reads: ['style-frame.png'],
        writes: ['concept.mp4'],
      },
    ],
  );

  return {
    estimated_credits: estimated,
    max_reserved_credits: maxReserved,
    line_items: [
      { label: '研究員（creative brief）', credits: researchCredits },
      { label: '作家（shot plan）', credits: writerCredits },
      { label: '平面設計師（style frame）', credits: styleFrameCredits },
      { label: '動畫師（5s I2V）', credits: animatorCredits },
    ],
    route_snapshot: execution_snapshot as unknown as Record<string, unknown>,
    execution_snapshot: execution_snapshot as unknown as ExecutionSnapshot,
  };
}

export function computeResearchWorkerQuote(
  workerId: string,
  input: { text?: string } = {},
  catalog?: CatalogDocument,
): QuoteComputation {
  const doc = resolveCatalog(catalog);
  const worker = doc.workers?.find((w) => w.id === workerId);
  if (!worker) {
    throw new Error('QUOTE_SOURCE_UNSUPPORTED');
  }
  const rateCardIds = (worker.rate_card_ids as string[] | undefined) ?? [];
  const text = input.text ?? '';
  const charCount = Math.max(1, text.trim().length);
  const estInputTokens = Math.max(200, Math.ceil(charCount / 4) + 400);
  const estOutputTokens = Math.min(4096, Math.max(400, Math.ceil(estInputTokens * 1.5)));
  const rateCards = doc.rate_cards;

  const creditFor = (tokens: number, cardId: string | undefined) => {
    if (!cardId || !rateCards?.[cardId]) return 0;
    const card = rateCards[cardId]!;
    const block = Number(card.unit_block_size) || 1000;
    const rate = Number(card.credits_per_unit_block) || 0;
    return (tokens / block) * rate;
  };

  const inputCard = rateCardIds.find((id) => id.includes('.input'));
  const outputCard = rateCardIds.find((id) => id.includes('.output'));
  const estimated = Math.round(
    creditFor(estInputTokens, inputCard) + creditFor(estOutputTokens, outputCard),
  );
  const maxReserved = Math.round(
    creditFor(estInputTokens, inputCard) + creditFor(8192, outputCard),
  );
  const routeKey = String(worker.model_route ?? 'lm.unknown');
  const route = doc.model_routes[routeKey];

  // Intern / zero-rate: keep legal 0 (no Math.max(1, …) rewrite).
  const isZeroRate = estimated === 0 && maxReserved === 0;

  return {
    estimated_credits: isZeroRate ? 0 : Math.max(1, estimated),
    max_reserved_credits: isZeroRate ? 0 : Math.max(1, maxReserved),
    line_items: [
      {
        label: String(worker.display_name ?? workerId),
        credits: isZeroRate ? 0 : Math.max(1, estimated),
      },
    ],
    route_snapshot: {
      worker_id: workerId,
      catalog_version: doc.catalog_version,
      provider: 'openrouter',
      frozen_at: new Date().toISOString(),
      steps: {
        [workerId]: {
          model_route: routeKey,
          runware_model_id: primaryModelId(route),
          capability: route?.capability ?? 'text',
          kind: route?.kind ?? null,
          logical_model_id: route?.logical_model_id ?? worker.logical_model_id ?? null,
        },
      },
    },
  };
}

export function computeQuote(
  sourceType: 'crew' | 'worker',
  sourceId: string,
  input: { text?: string; preserve_mode?: boolean } = {},
  catalog?: CatalogDocument,
): QuoteComputation {
  if (sourceType === 'crew' && sourceId === SNOW_CREW_ID) {
    return computeSnowQuote(catalog);
  }
  if (sourceType === 'crew' && sourceId === 'official.structured-pdf-studio') {
    return computePdfQuote(input, catalog);
  }
  if (sourceType === 'crew' && sourceId === 'official.idea-to-video-concept') {
    return computeIdeaToVideoQuote(input, catalog);
  }
  if (sourceType === 'crew' && sourceId === SOCIAL_POST_CREW_ID) {
    return computeSocialPostQuote(input, catalog);
  }
  if (sourceType === 'crew' && sourceId === PHOTO_RESTYLE_CREW_ID) {
    return computePhotoRestyleQuote(input, catalog);
  }
  if (sourceType === 'crew' && sourceId === ILLUSTRATED_PDF_CREW_ID) {
    return computeIllustratedPdfQuote(input, catalog);
  }
  if (sourceType === 'crew' && sourceId === WALLPAPER_OUTPAINT_CREW_ID) {
    return computeWallpaperOutpaintQuote(input, catalog);
  }
  if (sourceType === 'crew' && sourceId === QA_BRIEF_CREW_ID) {
    return computeQaBriefQuote(input, catalog);
  }
  if (sourceType === 'crew' && sourceId === BRAND_VISUAL_CREW_ID) {
    return computeBrandVisualQuote(input, catalog);
  }
  if (sourceType === 'crew' && sourceId === KNOWLEDGE_BRIEF_CREW_ID) {
    return computeKnowledgeBriefQuote(input, catalog);
  }
  if (sourceType === 'crew' && sourceId === DOCUMENT_INTELLIGENCE_CREW_ID) {
    return computeDocumentIntelligenceQuote(input, catalog);
  }
  if (sourceType === 'crew' && sourceId === SHORT_VIDEO_MUX_CREW_ID) {
    return computeShortVideoMuxQuote(input, catalog);
  }
  if (
    sourceType === 'worker' &&
    (sourceId.startsWith('researcher.junior.') || sourceId.startsWith('researcher.senior.'))
  ) {
    return computeResearchWorkerQuote(sourceId, input, catalog);
  }
  throw new Error('QUOTE_SOURCE_UNSUPPORTED');
}

/**
 * Document Intelligence Quote — local born-digital extract (flat utility Credits).
 * Not OCR.per_page (OCR worker not runtime_ready).
 */
export function computeDocumentIntelligenceQuote(
  _input: { text?: string; asset_ids?: string[] } = {},
  catalog?: CatalogDocument,
): QuoteComputation {
  const doc = resolveCatalog(catalog);
  const extractCredits = rateCardCredits(doc, 'tool.text_normalize.per_job', 1);
  const estimated = Math.max(1, extractCredits);
  const maxReserved = estimated;

  const steps = [
    {
      worker_id: 'text_normalizer.utility.local',
      model_route: 'tool.text_normalize',
      legacy_worker_id: 'document_ocr.standard',
    },
  ];
  const execution_snapshot = buildOfficialCatalogExecutionSnapshot(
    doc,
    DOCUMENT_INTELLIGENCE_CREW_ID,
    steps,
    estimated,
    maxReserved,
    [
      {
        step_order: 1,
        worker_id: steps[0]!.worker_id,
        reads: ['user_document'],
        writes: ['source-assumption-ledger.md', 'intelligence-report.md'],
      },
    ],
  );

  return {
    estimated_credits: estimated,
    max_reserved_credits: maxReserved,
    line_items: [{ label: '文件抽取（本地／非 OCR）', credits: estimated }],
    route_snapshot: execution_snapshot as unknown as Record<string, unknown>,
    execution_snapshot: execution_snapshot as unknown as ExecutionSnapshot,
  };
}

/**
 * Short Video Mux Quote — local ffmpeg mux (flat utility Credits).
 * Not generative video; not Idea-to-Video.
 */
export function computeShortVideoMuxQuote(
  _input: { text?: string; asset_ids?: string[] } = {},
  catalog?: CatalogDocument,
): QuoteComputation {
  const doc = resolveCatalog(catalog);
  const muxCredits = rateCardCredits(doc, 'tool.video_process.per_job', 1);
  const estimated = Math.max(1, muxCredits);
  const maxReserved = estimated;

  const steps = [
    {
      worker_id: 'video_processor.utility.local',
      model_route: 'tool.video_processor',
      legacy_worker_id: 'video_editor.utility',
    },
  ];
  const execution_snapshot = buildOfficialCatalogExecutionSnapshot(
    doc,
    SHORT_VIDEO_MUX_CREW_ID,
    steps,
    estimated,
    maxReserved,
    [
      {
        step_order: 1,
        worker_id: steps[0]!.worker_id,
        reads: ['user_video', 'user_or_platform_audio'],
        writes: ['muxed.mp4'],
      },
    ],
  );

  return {
    estimated_credits: estimated,
    max_reserved_credits: maxReserved,
    line_items: [{ label: '短片 mux（本地 ffmpeg）', credits: estimated }],
    route_snapshot: execution_snapshot as unknown as Record<string, unknown>,
    execution_snapshot: execution_snapshot as unknown as ExecutionSnapshot,
  };
}
