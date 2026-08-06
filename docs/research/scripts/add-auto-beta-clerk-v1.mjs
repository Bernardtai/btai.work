#!/usr/bin/env node
/**
 * Add OpenRouter Auto Router (Beta) as mid general assistant (2026-07-29):
 * clerk.mid.auto-beta — 通用小助手
 *
 * Pricing: OR bills at routed-model rate (variable). Catalog cannot Capture by
 * live routed model (ADR-0008: bake 2× rate cards at catalog time). Use
 * provisional blended $/M from Auto Router Top-model usage shares (normalized
 * over the 5 listed models; unknown ~5.9% assumed = known mix).
 *
 * Live OR $/M (2026-07-29 /api/v1/models):
 *   deepseek/deepseek-v4-flash-0731 $0.14 / $0.28   share 34.4%
 *   deepseek/deepseek-v4-pro       $0.435 / $0.87  share 33.8%
 *   z-ai/glm-5.2                  $0.7574 / $2.3804 share 19.0%
 *   google/gemini-3.6-flash       $1.50 / $7.50   share 4.1%
 *   google/gemini-2.5-flash-lite  $0.10 / $0.40   share 2.7%
 * Known sum 94.0% → normalize → blended $0.4290 / $1.2351 per M
 * Credits (ADR-0008): round2(usd_per_m × 2 × (1e6/12) / 1000)
 *   → 71.51 / 1k in, 205.84 / 1k out
 *
 * Run: node docs/research/scripts/add-auto-beta-clerk-v1.mjs
 * Then: node docs/research/scripts/validate-worker-catalog.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const catalogPath = resolve(root, 'plan/worker-catalog.json');
const catalog = JSON.parse(readFileSync(catalogPath, 'utf8'));

const NEW_VERSION = '2026-07-29-add-auto-beta-clerk-v1';
const WORKER_ID = 'clerk.mid.auto-beta';
const LM_KEY = 'lm.auto-beta';
const PROVIDER_MODEL = 'openrouter/auto-beta';
const LOGICAL = 'auto-beta';
const RC_IN = 'text.auto-beta.input';
const RC_OUT = 'text.auto-beta.output';

const USD_PER_MILLION_CREDITS = 12;
const CREDITS_PER_USD = 1_000_000 / USD_PER_MILLION_CREDITS;
const MARKUP = 2;
const FORMULA_1K =
  'credits_per_1k = round2(usd_per_m × 2 × (1_000_000/12) / 1000); basis = provisional blended Auto Router top-share';

function round2(n) {
  return Math.round(n * 100) / 100;
}
function round4(n) {
  return Math.round(n * 10000) / 10000;
}
function creditsPer1kFromUsdPerM(usdPerM) {
  return round2((usdPerM * MARKUP * CREDITS_PER_USD) / 1000);
}

// Usage shares from OpenRouter Auto Router (Beta) Top models (user-provided).
const TOP = [
  { id: 'deepseek/deepseek-v4-flash-0731', share: 34.4, in: 0.14, out: 0.28 },
  { id: 'deepseek/deepseek-v4-pro', share: 33.8, in: 0.435, out: 0.87 },
  { id: 'z-ai/glm-5.2', share: 19.0, in: 0.7574, out: 2.3804 },
  { id: 'google/gemini-3.6-flash', share: 4.1, in: 1.5, out: 7.5 },
  { id: 'google/gemini-2.5-flash-lite', share: 2.7, in: 0.1, out: 0.4 },
];
const knownShare = TOP.reduce((s, m) => s + m.share, 0);
let blendedIn = 0;
let blendedOut = 0;
for (const m of TOP) {
  const w = m.share / knownShare;
  blendedIn += w * m.in;
  blendedOut += w * m.out;
}
blendedIn = round4(blendedIn);
blendedOut = round4(blendedOut);
const creditsIn = creditsPer1kFromUsdPerM(blendedIn);
const creditsOut = creditsPer1kFromUsdPerM(blendedOut);

const BASE_PROMPT =
  "Follow the user's input language and reply in the same language. " +
  'Organize answers with clear structure (headings, lists, sections). ' +
  'Never invent model or provider names. Flag uncertainty briefly.';

function textConfigSchema(maxOut) {
  return {
    thinking_mode: {
      type: 'enum',
      values: ['normal', 'thinking'],
      default: 'normal',
      user_visible: false,
      admin_editable: true,
      description_zh: '普通推理 vs 深度思考（provider 支援時）',
      description_en: 'Normal vs extended thinking when provider supports it',
    },
    max_output_tokens: {
      type: 'integer',
      min: 256,
      max: maxOut,
      default: Math.min(4096, maxOut),
      user_visible: false,
      admin_editable: true,
    },
    temperature: {
      type: 'number',
      min: 0,
      max: 2,
      default: 0.7,
      user_visible: false,
      admin_editable: true,
    },
  };
}

// Idempotent
catalog.workers = catalog.workers.filter((w) => w.id !== WORKER_ID);
delete catalog.model_routes[LM_KEY];
delete catalog.rate_cards[RC_IN];
delete catalog.rate_cards[RC_OUT];

catalog.rate_cards[RC_IN] = {
  unit: 'token',
  credits_per_unit_block: creditsIn,
  unit_block_size: 1000,
  markup_baked_in: true,
  basis: 'provisional_blended_auto_router_top_share_x2',
  provisional: true,
  note: `Auto Router (Beta) blended prompt $${blendedIn}/M (Top-5 share normalized; OR live 2026-07-29) → ${creditsIn} Credits / 1k (ADR-0008 2×; provisional — OR bills routed model)`,
  formula: FORMULA_1K,
  cost_basis_usd_per_m: blendedIn,
};

catalog.rate_cards[RC_OUT] = {
  unit: 'token',
  credits_per_unit_block: creditsOut,
  unit_block_size: 1000,
  markup_baked_in: true,
  basis: 'provisional_blended_auto_router_top_share_x2',
  provisional: true,
  note: `Auto Router (Beta) blended completion $${blendedOut}/M (Top-5 share normalized; OR live 2026-07-29) → ${creditsOut} Credits / 1k (ADR-0008 2×; provisional — OR bills routed model)`,
  formula: FORMULA_1K,
  cost_basis_usd_per_m: blendedOut,
};

catalog.model_routes[LM_KEY] = {
  runware_model_id: PROVIDER_MODEL,
  capability: 'text',
  csv_ref: 'text_image_to_text / Auto Router (Beta) / openrouter/auto-beta',
  logical_model_id: LOGICAL,
  context_window: 2000000,
  bindings: [
    {
      provider: 'openrouter',
      provider_model_id: PROVIDER_MODEL,
      priority: 1,
      cost_basis_usd_per_m_prompt: blendedIn,
      cost_basis_usd_per_m_completion: blendedOut,
      cost_basis_provisional: true,
      cost_basis_source:
        'openrouter_auto_beta_blended_top5_share_normalized_live_api_2026-07-29',
    },
  ],
  rate_card_ids: [RC_IN, RC_OUT],
  abilities: {
    vision: true,
    thinking: true,
    structured_output: true,
    tool_use: true,
    input_modalities: ['text', 'image', 'file', 'audio', 'video'],
    output_modalities: ['text', 'image'],
    options: {
      max_output_tokens: 65536,
      temperature_default: 0.7,
      thinking_budget: null,
    },
  },
  config_schema: textConfigSchema(65536),
  search_tags: [
    'general',
    'assistant',
    'router',
    'auto',
    'multimodal',
    'mid',
    'planning:use-for-general-assistant',
    'planning:prefer-specialist-when-known',
  ],
  display_name: 'Auto Router (Beta)',
  multi_provider: false,
  providers: ['openrouter'],
  pricing_class: 'or_variable_routed_blended_provisional',
  note:
    'OR openrouter/auto-beta only. Task-aware router; billed by OR at routed-model rate. Catalog uses provisional blended Top-share rate cards (ADR-0008 cannot Capture live routed cost). Unknown ~5.9% share assumed = known mix (normalize 94%→100%).',
};

const worker = {
  id: WORKER_ID,
  tier: 'mid',
  modality: 'text',
  display_name: '通用小助手',
  display_name_en: 'General Assistant',
  output_type: 'markdown',
  model_route: LM_KEY,
  logical_model_id: LOGICAL,
  runware_model_id: PROVIDER_MODEL,
  price_profile_key: 'text_fast',
  route_tier: 'standard',
  catalog_tier: 'base_model',
  executable: true,
  internal_steps: null,
  v0_roster: false,
  person_name: 'Auto',
  person_name_zh: '小助',
  person_name_zh_cn: '小助',
  person_names: {
    en: 'Auto',
    'zh-TW': '小助',
    'zh-CN': '小助',
  },
  role_title: '中級文書助手',
  role_title_en: 'Mid Clerk',
  role_family: 'clerk',
  role_family_zh: '文書助手',
  specialties: [
    '通用小助手（任務感知路由）',
    '廣域多模態問答',
    '不知選誰時的預設入口',
  ],
  specialty_tags: [
    '通用小助手（任務感知路由）',
    '廣域多模態問答',
    '不知選誰時的預設入口',
  ],
  context_window: 2000000,
  rate_unit: 'token',
  official_crews: [],
  edit_crew_pool: true,
  bindings: [
    {
      provider: 'openrouter',
      provider_model_id: PROVIDER_MODEL,
      priority: 1,
      cost_basis_usd_per_m_prompt: blendedIn,
      cost_basis_usd_per_m_completion: blendedOut,
      cost_basis_provisional: true,
      cost_basis_source:
        'openrouter_auto_beta_blended_top5_share_normalized_live_api_2026-07-29',
    },
  ],
  rate_card_ids: [RC_IN, RC_OUT],
  search_tags: [
    'general',
    'assistant',
    'router',
    'auto',
    'multimodal',
    'clerk',
    'mid',
    'planning:use-for-general-assistant',
    'planning:prefer-specialist-when-known',
    'planning:not-for-guaranteed-model-quality',
  ],
  base_prompt: `${BASE_PROMPT} Act as a capable general-purpose studio assistant: clarify goals, propose structured next steps, and deliver practical drafts. When the task clearly needs a specialist (coding, research, illustration, video, transcription), say so briefly and still help within scope. Do not claim a specific underlying model.`,
  description:
    '選用時機：任務類型不明、需要通用多模態小助手、或想讓系統依任務自動挑熱門模型時。能力覆蓋廣（文字／圖／影音輸入；文字為主，偶可圖像輸出）。不適合：已知要固定品質的專家工作（改選作家／研究員／開發工程師等專職）、0 Credits 試稿（用實習生文員）、或必須保證同一模型輸出風格的正式交付。計價為暫定加權平均 Credits（實際 OR 依路由模型計費，可能偏離）。',
  model_display_name: 'Auto Router (Beta)',
  input_modalities: ['text', 'image', 'file', 'audio', 'video'],
  output_modalities: ['text', 'image'],
  visibility: 'public',
  sort_order: 45,
  featured: true,
  status: 'active',
  legacy_ids: [],
  identity_note:
    'Worker unique key = role packaging + single logical model; tier/job title are attributes, not unique keys.',
  abilities: catalog.model_routes[LM_KEY].abilities,
  pricing_class: 'or_variable_routed_blended_provisional',
  notes:
    'OR-only meta-router. Catalog rate cards are provisional blended Top-5 share (normalized); OR invoice = routed model. Margin risk if routed to Gemini 3.6 Flash etc. Beta API may change. Distinct from clerk.intern:* (free drafts) and role specialists (writer/researcher/developer).',
};

catalog.workers.push(worker);

catalog.catalog_version = NEW_VERSION;
catalog.provider_note = `${NEW_VERSION}: Added openrouter/auto-beta as clerk.mid.auto-beta (通用小助手). Provisional blended rate cards from Top-model usage shares × ADR-0008 2×. OR bills variable routed-model rates — catalog cannot Capture live routed cost.`;

if (catalog.pricing_research) {
  catalog.pricing_research.fetched_at = '2026-07-29';
  catalog.pricing_research.add_auto_beta_clerk_v1 = {
    worker_id: WORKER_ID,
    model_route: LM_KEY,
    provider_model_id: PROVIDER_MODEL,
    blended_usd_per_m_prompt: blendedIn,
    blended_usd_per_m_completion: blendedOut,
    credits_per_1k_input: creditsIn,
    credits_per_1k_output: creditsOut,
    rate_card_ids: [RC_IN, RC_OUT],
    share_basis: 'OR Auto Router Top models; normalize known 94% (exclude unlisted ~5.9% as = known mix)',
    components: TOP,
    caveats: [
      'OR prices response at routed model rate (variable)',
      'ADR-0008 Capture uses fixed rate card only',
      'Margin risk on expensive routes (e.g. gemini-3.6-flash)',
      'Beta router; share mix and model pool can change',
    ],
  };
}

writeFileSync(catalogPath, `${JSON.stringify(catalog, null, 2)}\n`);

console.log(
  JSON.stringify(
    {
      catalog_version: NEW_VERSION,
      workers: catalog.workers.length,
      added: WORKER_ID,
      blended_usd_per_m: { prompt: blendedIn, completion: blendedOut },
      credits_per_1k: { input: creditsIn, output: creditsOut },
      known_share_pct: knownShare,
      rate_cards: [RC_IN, RC_OUT],
    },
    null,
    2,
  ),
);
