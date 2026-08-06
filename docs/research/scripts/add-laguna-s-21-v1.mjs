#!/usr/bin/env node
/**
 * Add Laguna S 2.1 free as coding-specialist intern (2026-07-29):
 * developer.intern.laguna-s-2.1-free — OR-only free coding agent
 *
 * Distinct from developer.mid.minimax-m3 (paid mid, multimodal, 1M ctx).
 * Credits: OR :free → intern.zero (0 Credits), ADR-0008.
 *
 * Run: node docs/research/scripts/add-laguna-s-21-v1.mjs
 * Then: node docs/research/scripts/validate-worker-catalog.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const catalogPath = resolve(root, 'plan/worker-catalog.json');
const catalog = JSON.parse(readFileSync(catalogPath, 'utf8'));

const NEW_VERSION = '2026-07-29-add-laguna-s-21-v1';
const WORKER_ID = 'developer.intern.laguna-s-2.1-free';
const LM_KEY = 'lm.laguna-s-2.1-free';
const PROVIDER_MODEL = 'poolside/laguna-s-2.1:free';
const LOGICAL = 'laguna-s-2.1-free';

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

// Idempotent: remove prior inserts from a re-run
catalog.workers = catalog.workers.filter((w) => w.id !== WORKER_ID);
delete catalog.model_routes[LM_KEY];

catalog.model_routes[LM_KEY] = {
  runware_model_id: PROVIDER_MODEL,
  capability: 'text',
  csv_ref: 'text_image_to_text / free / Poolside Laguna S 2.1',
  logical_model_id: LOGICAL,
  context_window: 262144,
  bindings: [
    {
      provider: 'openrouter',
      provider_model_id: PROVIDER_MODEL,
      priority: 1,
      cost_basis_usd: 0,
      cost_basis_usd_per_m_prompt: 0,
      cost_basis_usd_per_m_completion: 0,
      cost_basis_provisional: false,
      cost_basis_source: 'openrouter_api_catalog_2026-07-29',
    },
  ],
  rate_card_ids: ['intern.zero'],
  abilities: {
    vision: false,
    thinking: true,
    structured_output: false,
    tool_use: true,
    input_modalities: ['text'],
    output_modalities: ['text'],
    options: {
      max_output_tokens: 32768,
      temperature_default: 0.3,
      thinking_budget: null,
    },
  },
  config_schema: textConfigSchema(32768),
  search_tags: [
    'free',
    'intern',
    'coding',
    'agentic',
    'software-engineering',
    'moe',
    'poolside',
    'tool-use',
  ],
  display_name: 'Laguna S 2.1 (free)',
  multi_provider: false,
  providers: ['openrouter'],
  pricing_class: 'or_free_only',
  note:
    'OR :free only. 118B MoE (~8B active); 262k ctx / 32k max out. Coding-agent specialist. Product intern.zero. Distinct from paid MiniMax M3 mid developer.',
};

const worker = {
  id: WORKER_ID,
  tier: 'intern',
  modality: 'text',
  display_name: '實習生開發工程師',
  display_name_en: 'Intern Developer',
  output_type: 'markdown',
  model_route: LM_KEY,
  logical_model_id: LOGICAL,
  runware_model_id: PROVIDER_MODEL,
  price_profile_key: 'intern_zero',
  route_tier: 'intern',
  catalog_tier: 'base_model',
  product_tier: 'intern',
  executable: true,
  internal_steps: null,
  v0_roster: false,
  person_name: 'Intern Laguna',
  person_name_zh: '實習生拉古娜',
  person_name_zh_cn: '实习生拉古娜',
  person_names: {
    en: 'Intern Laguna',
    'zh-TW': '實習生拉古娜',
    'zh-CN': '实习生拉古娜',
  },
  role_title: '實習生開發工程師',
  role_title_en: 'Intern Developer',
  role_family: 'developer',
  role_family_zh: '開發工程師',
  specialties: [
    '0 Credits agentic 編碼草稿',
    '軟體工程／終端任務試作',
    '長上下文程式碼 triage',
  ],
  specialty_tags: [
    '0 Credits agentic 編碼草稿',
    '軟體工程／終端任務試作',
    '長上下文程式碼 triage',
  ],
  context_window: 262144,
  rate_unit: 'token',
  official_crews: [],
  edit_crew_pool: true,
  bindings: catalog.model_routes[LM_KEY].bindings,
  rate_card_ids: ['intern.zero'],
  search_tags: [
    'intern',
    'free',
    'coding',
    'agentic',
    'software-engineering',
    'tool-use',
    'zero-credits',
    'moe',
    'planning:use-for-free-agentic-coding',
    'planning:not-for-paid-production-reliability',
  ],
  base_prompt: `${BASE_PROMPT} Prefer actionable coding plans, diffs, and verification steps. For agentic software-engineering tasks, keep milestones, risks, and test checklists. Do not invent APIs, file contents, or command output. Note when free-tier rate limits or reliability may require a paid mid developer instead.`,
  description:
    '選用時機：0 Credits、需要軟體工程／agentic 編碼草稿、終端／repo 任務試作、或長上下文程式碼 triage 時（Terminal-Bench／DeepSWE 類 coding specialist）。擅長工具導向步驟與工程驗證清單。不適合：付費生產級可靠長程 agent（用中級開發工程師 MiniMax M3）、多模態圖／影脈絡工程、正式深度研究論證、或一般文案草稿（用實習生文員／研究員）。注意：免費層有 rate limit，輸入／輸出可能被 provider 用於訓練；勿當付費 SLA 替代。',
  model_display_name: 'Laguna S 2.1 (free)',
  input_modalities: ['text'],
  output_modalities: ['text'],
  visibility: 'public',
  sort_order: 44,
  featured: false,
  status: 'active',
  legacy_ids: [],
  identity_note:
    'Worker unique key = role packaging + single logical model; tier/job title are attributes, not unique keys.',
  abilities: catalog.model_routes[LM_KEY].abilities,
  pricing_class: 'or_free_only',
  notes:
    'OR free only. Coding-specialist intern packaging — distinct from developer.mid.minimax-m3 (paid mid, multimodal, 1M ctx) and from clerk.intern:* (general draft). Free-tier rate limits + possible training use of I/O.',
};

catalog.workers.push(worker);

catalog.catalog_version = NEW_VERSION;
catalog.provider_note =
  '2026-07-29-add-laguna-s-21-v1: Added Poolside Laguna S 2.1 free as developer.intern coding specialist (OR-only, intern.zero). Complements developer.mid.minimax-m3. ADR-0008 free→0 Credits.';

if (catalog.pricing_research) {
  catalog.pricing_research.fetched_at = '2026-07-29';
  catalog.pricing_research.free_model_notes = [
    ...(catalog.pricing_research.free_model_notes || []),
    'Added OR-only free: poolside/laguna-s-2.1:free (developer.intern coding specialist; 262k ctx / 32k out).',
  ];
  catalog.pricing_research.add_laguna_s_21_v1 = {
    worker_id: WORKER_ID,
    model_route: LM_KEY,
    provider_model_id: PROVIDER_MODEL,
    credits: 0,
    rate_card_ids: ['intern.zero'],
    context_window: 262144,
    max_output_tokens: 32768,
  };
}

writeFileSync(catalogPath, `${JSON.stringify(catalog, null, 2)}\n`);

console.log(
  JSON.stringify(
    {
      catalog_version: NEW_VERSION,
      workers: catalog.workers.length,
      added: WORKER_ID,
      credits: 0,
      rate_card: 'intern.zero',
      specialty_vs: 'developer.mid.minimax-m3 (paid mid) — this is free coding intern',
    },
    null,
    2,
  ),
);
