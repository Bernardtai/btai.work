#!/usr/bin/env node
/**
 * Add 4 canonical workers (2026-07-29):
 * 1) graphic_designer.mid.krea-2-medium-turbo — fast doc/graphic illustration
 * 2) researcher.intern.ling-3.0-flash-free — free long-context research triage
 * 3) content_moderator.intern.nemotron-3.5-content-safety-free — free multimodal safety
 * 4) developer.mid.minimax-m3 — multimodal agentic coding / long-horizon
 *
 * Credits: ADR-0008 2× — credits = round2(usd × 2 × (1_000_000/12)); tokens /1000.
 * Free → intern.zero (0 Credits).
 *
 * Run: node docs/research/scripts/add-four-workers-v1.mjs
 * Then: node docs/research/scripts/validate-worker-catalog.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const catalogPath = resolve(root, 'plan/worker-catalog.json');
const catalog = JSON.parse(readFileSync(catalogPath, 'utf8'));

const USD_PER_MILLION_CREDITS = 12;
const CREDITS_PER_USD = 1_000_000 / USD_PER_MILLION_CREDITS;
const MARKUP = 2;
const FORMULA_UNIT =
  'credits_per_unit = round2(usd_per_unit × 2 × (1_000_000/12)); basis = max-cost provider';
const FORMULA_1K =
  'credits_per_1k = round2(usd_per_m × 2 × (1_000_000/12) / 1000); basis = max-cost provider';

function round2(n) {
  return Math.round(n * 100) / 100;
}
function creditsPerUnitFromUsd(usd) {
  return round2(usd * MARKUP * CREDITS_PER_USD);
}
function creditsPer1kFromUsdPerM(usdPerM) {
  return round2((usdPerM * MARKUP * CREDITS_PER_USD) / 1000);
}

const NEW_VERSION = '2026-07-29-add-four-workers-v1';
const BASE_PROMPT =
  "Follow the user's input language and reply in the same language. " +
  'Organize answers with clear structure (headings, lists, sections). ' +
  'Never invent model or provider names. Flag uncertainty briefly.';

const IDS = [
  'graphic_designer.mid.krea-2-medium-turbo',
  'researcher.intern.ling-3.0-flash-free',
  'content_moderator.intern.nemotron-3.5-content-safety-free',
  'developer.mid.minimax-m3',
];

// Idempotent: remove prior inserts from a re-run
catalog.workers = catalog.workers.filter((w) => !IDS.includes(w.id));
for (const key of [
  'lm.krea-2-medium-turbo',
  'lm.ling-3.0-flash-free',
  'lm.nemotron-3.5-content-safety-free',
  'lm.minimax-m3',
]) {
  delete catalog.model_routes[key];
}
for (const key of [
  'image.krea-2-medium-turbo.per_image',
  'text.minimax-m3.input',
  'text.minimax-m3.output',
]) {
  delete catalog.rate_cards[key];
}

const kreaCredits = creditsPerUnitFromUsd(0.015);
const minimaxIn = creditsPer1kFromUsdPerM(0.3);
const minimaxOut = creditsPer1kFromUsdPerM(1.2);

catalog.rate_cards['image.krea-2-medium-turbo.per_image'] = {
  unit: 'image',
  credits_per_unit_block: kreaCredits,
  unit_block_size: 1,
  markup_baked_in: true,
  basis: 'max_provider_cost_x2',
  provisional: true,
  note: `Krea 2 Medium Turbo ~$0.015/image → ${kreaCredits} Credits / image (ADR-0008 2×; provisional OR list price)`,
  formula: FORMULA_UNIT,
  cost_basis_usd_per_unit: 0.015,
};

catalog.rate_cards['text.minimax-m3.input'] = {
  unit: 'token',
  credits_per_unit_block: minimaxIn,
  unit_block_size: 1000,
  markup_baked_in: true,
  basis: 'max_provider_cost_x2',
  provisional: false,
  note: `MiniMax M3 $0.30/M prompt → ${minimaxIn} Credits / 1k tokens (ADR-0008 2×; OR list)`,
  formula: FORMULA_1K,
  cost_basis_usd_per_m: 0.3,
};

catalog.rate_cards['text.minimax-m3.output'] = {
  unit: 'token',
  credits_per_unit_block: minimaxOut,
  unit_block_size: 1000,
  markup_baked_in: true,
  basis: 'max_provider_cost_x2',
  provisional: false,
  note: `MiniMax M3 $1.20/M completion → ${minimaxOut} Credits / 1k tokens (ADR-0008 2×; OR list)`,
  formula: FORMULA_1K,
  cost_basis_usd_per_m: 1.2,
};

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

function imageConfigSchema() {
  return {
    resolution: {
      type: 'enum',
      values: ['1k', '1.5k', '2k'],
      default: '1k',
      user_visible: true,
      admin_editable: true,
      description_zh: '輸出解析度檔位（1k / 1.5k / 2k）',
      description_en: 'Output resolution tier',
    },
    aspect_ratio: {
      type: 'enum',
      values: ['1:1', '16:9', '9:16', '4:3', '3:4'],
      default: '1:1',
      user_visible: true,
      admin_editable: true,
    },
  };
}

// --- model routes ---
catalog.model_routes['lm.krea-2-medium-turbo'] = {
  runware_model_id: 'krea/krea-2-medium-turbo',
  capability: 'image_generate',
  csv_ref: 'text_image_to_image / cheap / Krea 2 Medium Turbo',
  logical_model_id: 'krea-2-medium-turbo',
  context_window: null,
  bindings: [
    {
      provider: 'openrouter',
      provider_model_id: 'krea/krea-2-medium-turbo',
      priority: 1,
      cost_basis_usd: 0.015,
      cost_basis_usd_per_unit: 0.015,
      cost_basis_unit: 'image',
      cost_unit: 'image',
      cost_basis_provisional: true,
      cost_basis_source: 'openrouter_list_est_2026-07-29',
    },
    {
      provider: 'runware',
      provider_model_id: 'krea:krea@2-medium-turbo',
      priority: 2,
      cost_basis_usd: 0.015,
      cost_basis_usd_per_unit: 0.015,
      cost_basis_unit: 'image',
      cost_unit: 'image',
      cost_basis_provisional: true,
      cost_basis_source: 'runware_air_id_price_aligned_or_est_2026-07-29',
    },
  ],
  rate_card_ids: ['image.krea-2-medium-turbo.per_image'],
  abilities: {
    vision: false,
    thinking: false,
    structured_output: false,
    tool_use: false,
    input_modalities: ['text', 'image'],
    output_modalities: ['image'],
    options: {
      default_resolution: '1k',
      supported_resolutions: ['1k', '1.5k', '2k'],
    },
  },
  config_schema: imageConfigSchema(),
  search_tags: ['t2i', 'illustration', 'doc-art', 'fast', 'krea'],
  display_name: 'Krea 2 Medium Turbo',
  multi_provider: true,
  providers: ['openrouter', 'runware'],
  rate_basis_binding: {
    provider: 'openrouter',
    provider_model_id: 'krea/krea-2-medium-turbo',
    score: 0.015,
  },
  note: 'OR primary (catalog convention for this add); RW krea:krea@2-medium-turbo fallback. Unit cost ~$0.015 provisional.',
};

catalog.model_routes['lm.ling-3.0-flash-free'] = {
  runware_model_id: 'inclusionai/ling-3.0-flash:free',
  capability: 'text',
  csv_ref: 'text_image_to_text / free / Ling-3.0-flash',
  logical_model_id: 'ling-3.0-flash-free',
  context_window: 262144,
  bindings: [
    {
      provider: 'openrouter',
      provider_model_id: 'inclusionai/ling-3.0-flash:free',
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
    thinking: false,
    structured_output: true,
    tool_use: true,
    input_modalities: ['text'],
    output_modalities: ['text'],
    options: {
      max_output_tokens: 32768,
      temperature_default: 0.5,
      thinking_budget: null,
    },
  },
  config_schema: textConfigSchema(32768),
  search_tags: ['free', 'intern', 'research', 'long-context', 'moe', 'agentic'],
  display_name: 'Ling-3.0-flash (free)',
  multi_provider: false,
  providers: ['openrouter'],
  pricing_class: 'or_free_only',
  note: 'OR :free only. 124B MoE (~5.1B activated); 262k context. Product intern.zero.',
};

catalog.model_routes['lm.nemotron-3.5-content-safety-free'] = {
  runware_model_id: 'nvidia/nemotron-3.5-content-safety:free',
  capability: 'text',
  csv_ref: 'text_image_to_text / free / Nemotron 3.5 Content Safety',
  logical_model_id: 'nemotron-3.5-content-safety-free',
  context_window: 128000,
  bindings: [
    {
      provider: 'openrouter',
      provider_model_id: 'nvidia/nemotron-3.5-content-safety:free',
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
    vision: true,
    thinking: false,
    structured_output: true,
    tool_use: false,
    input_modalities: ['text', 'image'],
    output_modalities: ['text'],
    options: {
      max_output_tokens: 8192,
      temperature_default: 0.2,
      thinking_budget: null,
    },
  },
  config_schema: textConfigSchema(8192),
  search_tags: ['free', 'intern', 'safety', 'moderation', 'guardrail', 'multimodal'],
  display_name: 'Nemotron 3.5 Content Safety (free)',
  multi_provider: false,
  providers: ['openrouter'],
  pricing_class: 'or_free_only',
  note: 'OR :free multimodal guardrail (Gemma-3-4B FT). Text+image in → text out (safe/unsafe + categories).',
};

catalog.model_routes['lm.minimax-m3'] = {
  runware_model_id: 'minimax/minimax-m3',
  capability: 'text',
  csv_ref: 'text_image_to_text / mid / MiniMax M3',
  logical_model_id: 'minimax-m3',
  context_window: 1048576,
  bindings: [
    {
      provider: 'openrouter',
      provider_model_id: 'minimax/minimax-m3',
      priority: 1,
      cost_basis_usd_per_m_prompt: 0.3,
      cost_basis_usd_per_m_completion: 1.2,
      cost_basis_usd_per_m_cache_read: 0.06,
      cost_basis_provisional: false,
      cost_basis_source: 'openrouter_list_2026-07-29',
    },
    {
      provider: 'runware',
      provider_model_id: 'minimax:m3@0',
      priority: 2,
      cost_basis_usd_per_m_prompt: 0.3,
      cost_basis_usd_per_m_completion: 1.2,
      cost_basis_provisional: true,
      cost_basis_source: 'runware_air_minimax_m3_price_aligned_or_2026-07-29',
    },
  ],
  rate_card_ids: ['text.minimax-m3.input', 'text.minimax-m3.output'],
  abilities: {
    vision: true,
    thinking: false,
    structured_output: true,
    tool_use: true,
    input_modalities: ['text', 'image', 'video'],
    output_modalities: ['text'],
    options: {
      max_output_tokens: 65536,
      temperature_default: 0.7,
      thinking_budget: null,
    },
  },
  config_schema: textConfigSchema(65536),
  search_tags: [
    'coding',
    'agentic',
    'long-context',
    'multimodal',
    'tool-use',
    'minimax',
  ],
  display_name: 'MiniMax M3',
  multi_provider: true,
  providers: ['openrouter', 'runware'],
  rate_basis_binding: {
    provider: 'openrouter',
    provider_model_id: 'minimax/minimax-m3',
    score: 1.5,
  },
  note: 'OR primary + RW minimax:m3@0 fallback. Rate basis OR $0.30/$1.20 (cache read $0.06/M noted, not separate rate card yet).',
};

const workers = [
  {
    id: 'graphic_designer.mid.krea-2-medium-turbo',
    tier: 'mid',
    modality: 'image',
    display_name: '平面設計師',
    display_name_en: 'Graphic Designer',
    output_type: 'image',
    model_route: 'lm.krea-2-medium-turbo',
    logical_model_id: 'krea-2-medium-turbo',
    runware_model_id: 'krea/krea-2-medium-turbo',
    price_profile_key: 'image_generate',
    route_tier: 'standard',
    catalog_tier: 'base_model',
    executable: true,
    internal_steps: null,
    v0_roster: false,
    person_name: 'Ms Kira',
    person_name_zh: '綺拉',
    person_name_zh_cn: '绮拉',
    person_names: { en: 'Ms Kira', 'zh-TW': '綺拉', 'zh-CN': '绮拉' },
    role_title: '中級設計師',
    role_title_en: 'Mid Designer',
    role_family: 'designer',
    role_family_zh: '繪圖師',
    specialties: ['文件插圖快速迭代', '平面探索草稿', '低延遲 T2I'],
    specialty_tags: ['文件插圖快速迭代', '平面探索草稿', '低延遲 T2I'],
    context_window: null,
    rate_unit: 'image',
    official_crews: [],
    edit_crew_pool: true,
    bindings: catalog.model_routes['lm.krea-2-medium-turbo'].bindings,
    rate_card_ids: ['image.krea-2-medium-turbo.per_image'],
    search_tags: [
      'illustration',
      'doc-art',
      't2i',
      'fast-image',
      'graphic-explore',
      'planning:use-for-doc-illustration',
    ],
    base_prompt: `${BASE_PROMPT} Prefer clean compositions for documentation, slides, and graphic exploration. Follow aspect ratio and style constraints; optimize for fast iteration over final brand polish.`,
    description:
      '選用時機：需要快速文件插圖、平面設計探索、大量低延遲視覺草稿時。擅長速度優先的 T2I 迭代。不適合：官方 PDF 定稿配圖（用初級平面設計 Seedream）、高精度品牌定稿（用高級平面設計）、或局部修圖（用圖像編輯）。',
    model_display_name: 'Krea 2 Medium Turbo',
    input_modalities: ['text', 'image'],
    output_modalities: ['image'],
    visibility: 'public',
    sort_order: 40,
    featured: false,
    status: 'active',
    legacy_ids: [],
    identity_note:
      'Worker unique key = role packaging + single logical model; tier/job title are attributes, not unique keys.',
    abilities: catalog.model_routes['lm.krea-2-medium-turbo'].abilities,
  },
  {
    id: 'researcher.intern.ling-3.0-flash-free',
    tier: 'intern',
    modality: 'text',
    display_name: '實習生研究員',
    display_name_en: 'Intern Researcher',
    output_type: 'markdown',
    model_route: 'lm.ling-3.0-flash-free',
    logical_model_id: 'ling-3.0-flash-free',
    runware_model_id: 'inclusionai/ling-3.0-flash:free',
    price_profile_key: 'intern_zero',
    route_tier: 'intern',
    catalog_tier: 'domain_research',
    product_tier: 'intern',
    executable: true,
    internal_steps: null,
    v0_roster: false,
    person_name: 'Intern Ling',
    person_name_zh: '實習生凌',
    person_name_zh_cn: '实习生凌',
    person_names: {
      en: 'Intern Ling',
      'zh-TW': '實習生凌',
      'zh-CN': '实习生凌',
    },
    role_title: '實習生研究員',
    role_title_en: 'Intern Researcher',
    role_family: 'researcher',
    role_family_zh: '研究員',
    specialties: [
      '0 Credits 長文 triage',
      'Agentic 草稿整理',
      '超長上下文濃縮',
    ],
    specialty_tags: [
      '0 Credits 長文 triage',
      'Agentic 草稿整理',
      '超長上下文濃縮',
    ],
    context_window: 262144,
    rate_unit: 'token',
    official_crews: [],
    edit_crew_pool: true,
    bindings: catalog.model_routes['lm.ling-3.0-flash-free'].bindings,
    rate_card_ids: ['intern.zero'],
    search_tags: [
      'intern',
      'free',
      'research',
      'triage',
      'long-context',
      'moe',
      'zero-credits',
      'planning:use-for-free-long-context-triage',
    ],
    base_prompt: `${BASE_PROMPT} Prefer structured triage: key points, open questions, and next-step recommendations. Favor token-efficient briefs over exhaustive essays. Suitable for long-document intake; note low-confidence areas.`,
    description:
      '選用時機：0 Credits、需要長上下文 triage／研究草稿／agentic 輕量整理時（大量文件先濃縮再決定下一步）。擅長 token 效率與生產級推理草稿。不適合：正式深度論證（用高級研究員）、付費短 brief 品質優先（用初級研究員）、或只要 QA checklist（用品管）。',
    model_display_name: 'Ling-3.0-flash (free)',
    input_modalities: ['text'],
    output_modalities: ['text'],
    visibility: 'public',
    sort_order: 41,
    featured: false,
    status: 'active',
    legacy_ids: [],
    identity_note:
      'Worker unique key = role packaging + single logical model; tier/job title are attributes, not unique keys.',
    abilities: catalog.model_routes['lm.ling-3.0-flash-free'].abilities,
    pricing_class: 'or_free_only',
    notes:
      'OR free only. Distinct from clerk.intern:* (general draft) — research/triage packaging for long-context MoE.',
  },
  {
    id: 'content_moderator.intern.nemotron-3.5-content-safety-free',
    tier: 'intern',
    modality: 'text',
    display_name: '內容審核員',
    display_name_en: 'Content Moderator',
    output_type: 'markdown',
    model_route: 'lm.nemotron-3.5-content-safety-free',
    logical_model_id: 'nemotron-3.5-content-safety-free',
    runware_model_id: 'nvidia/nemotron-3.5-content-safety:free',
    price_profile_key: 'intern_zero',
    route_tier: 'intern',
    catalog_tier: 'base_model',
    product_tier: 'intern',
    executable: true,
    internal_steps: null,
    v0_roster: false,
    person_name: 'Intern Guard',
    person_name_zh: '實習生衛',
    person_name_zh_cn: '实习生卫',
    person_names: {
      en: 'Intern Guard',
      'zh-TW': '實習生衛',
      'zh-CN': '实习生卫',
    },
    role_title: '實習生內容審核員',
    role_title_en: 'Intern Content Moderator',
    role_family: 'content_moderator',
    role_family_zh: '內容審核',
    specialties: [
      '輸入／輸出安全分級',
      '多模態護欄',
      '類別＋可選理由',
    ],
    specialty_tags: [
      '輸入／輸出安全分級',
      '多模態護欄',
      '類別＋可選理由',
    ],
    context_window: 128000,
    rate_unit: 'token',
    official_crews: [],
    edit_crew_pool: true,
    bindings: catalog.model_routes['lm.nemotron-3.5-content-safety-free'].bindings,
    rate_card_ids: ['intern.zero'],
    search_tags: [
      'intern',
      'free',
      'safety',
      'moderation',
      'guardrail',
      'multimodal',
      'zero-credits',
      'planning:use-for-content-safety',
    ],
    base_prompt: `${BASE_PROMPT} Act as a content-safety guardrail. Classify input and/or candidate responses as safe/unsafe with category labels. When asked, include brief reasoning. Prefer structured verdicts over creative rewriting. Do not invent model names.`,
    description:
      '選用時機：需要對文字／圖像輸入或 LLM／VLM 回覆做安全審核（safe/unsafe、類別、可選理由）時。擅長輕量多模態護欄前置／後置檢查。不適合：文稿完整性／格式 QA（用品管）、深度研究、或創作式改寫。',
    model_display_name: 'Nemotron 3.5 Content Safety (free)',
    input_modalities: ['text', 'image'],
    output_modalities: ['text'],
    visibility: 'public',
    sort_order: 42,
    featured: false,
    status: 'active',
    legacy_ids: [],
    identity_note:
      'Worker unique key = role packaging + single logical model; tier/job title are attributes, not unique keys.',
    abilities: catalog.model_routes['lm.nemotron-3.5-content-safety-free'].abilities,
    pricing_class: 'or_free_only',
    notes:
      'New role_family content_moderator — distinct from quality_inspector (draft QA). OR free only.',
  },
  {
    id: 'developer.mid.minimax-m3',
    tier: 'mid',
    modality: 'text',
    display_name: '開發工程師',
    display_name_en: 'Developer',
    output_type: 'markdown',
    model_route: 'lm.minimax-m3',
    logical_model_id: 'minimax-m3',
    runware_model_id: 'minimax/minimax-m3',
    price_profile_key: 'text_fast',
    route_tier: 'standard',
    catalog_tier: 'base_model',
    executable: true,
    internal_steps: null,
    v0_roster: false,
    person_name: 'Mr Max',
    person_name_zh: '馬克斯',
    person_name_zh_cn: '马克斯',
    person_names: { en: 'Mr Max', 'zh-TW': '馬克斯', 'zh-CN': '马克斯' },
    role_title: '中級開發工程師',
    role_title_en: 'Mid Developer',
    role_family: 'developer',
    role_family_zh: '開發工程師',
    specialties: [
      '長程 agentic 編碼',
      '多模態理解＋工具使用',
      '百萬級上下文任務',
    ],
    specialty_tags: [
      '長程 agentic 編碼',
      '多模態理解＋工具使用',
      '百萬級上下文任務',
    ],
    context_window: 1048576,
    rate_unit: 'token',
    official_crews: [],
    edit_crew_pool: true,
    bindings: catalog.model_routes['lm.minimax-m3'].bindings,
    rate_card_ids: ['text.minimax-m3.input', 'text.minimax-m3.output'],
    search_tags: [
      'coding',
      'agentic',
      'tool-use',
      'long-context',
      'multimodal',
      'planning:use-for-agentic-coding',
    ],
    base_prompt: `${BASE_PROMPT} Prefer actionable plans, code, and tool-call oriented steps. For long-horizon tasks, keep milestones, risks, and verification checklists. Use multimodal evidence when provided; do not invent APIs or file contents.`,
    description:
      '選用時機：需要長程 agentic 編碼、工具使用、或多模態（圖／影）脈絡下的工程任務時；1M 上下文適合大型 repo／長對話。不適合：只要快速短 brief（用初級研究員）、深度學術論證（用高級研究員）、或 0 Credits 試稿（用實習生）。',
    model_display_name: 'MiniMax M3',
    input_modalities: ['text', 'image', 'video'],
    output_modalities: ['text'],
    visibility: 'public',
    sort_order: 43,
    featured: false,
    status: 'active',
    legacy_ids: [],
    identity_note:
      'Worker unique key = role packaging + single logical model; tier/job title are attributes, not unique keys.',
    abilities: catalog.model_routes['lm.minimax-m3'].abilities,
    notes:
      'OR primary; RW minimax:m3@0 dual-bound. Dedicated rate cards (not shared text.mid Gemini rates). Cache read $0.06/M noted on binding only.',
  },
];

catalog.workers.push(...workers);

catalog.catalog_version = NEW_VERSION;
catalog.provider_note =
  '2026-07-29-add-four-workers-v1: Added Krea 2 Medium Turbo (doc illustration), Ling-3.0-flash free research intern, ' +
  'Nemotron 3.5 Content Safety free moderator, MiniMax M3 developer (OR+RW). ADR-0008 2× credits.';

if (catalog.pricing_research) {
  catalog.pricing_research.fetched_at = '2026-07-29';
  const dual = new Set(catalog.pricing_research.dual_provider_routes || []);
  dual.add('lm.krea-2-medium-turbo');
  dual.add('lm.minimax-m3');
  catalog.pricing_research.dual_provider_routes = [...dual];
  catalog.pricing_research.dual_provider_notes = [
    ...(catalog.pricing_research.dual_provider_notes || []),
    'Krea 2 Medium Turbo: OR krea/krea-2-medium-turbo + RW krea:krea@2-medium-turbo (~$0.015/image provisional)',
    'MiniMax M3: OR minimax/minimax-m3 + RW minimax:m3@0; rate basis OR $0.30/$1.20',
  ];
  catalog.pricing_research.free_model_notes = [
    ...(catalog.pricing_research.free_model_notes || []),
    'Added OR-only free: inclusionai/ling-3.0-flash:free (researcher.intern), nvidia/nemotron-3.5-content-safety:free (content_moderator.intern).',
  ];
  catalog.pricing_research.add_four_workers_v1 = {
    krea_credits_per_image: kreaCredits,
    minimax_credits_per_1k_input: minimaxIn,
    minimax_credits_per_1k_output: minimaxOut,
    worker_ids: IDS,
  };
}

writeFileSync(catalogPath, `${JSON.stringify(catalog, null, 2)}\n`);

console.log(
  JSON.stringify(
    {
      catalog_version: NEW_VERSION,
      workers: catalog.workers.length,
      added: IDS,
      credits: {
        krea_per_image: kreaCredits,
        formula_check_krea: 'round2(0.015 × 2 × (1e6/12)) = 2500',
        minimax_input_per_1k: minimaxIn,
        formula_check_minimax_in: 'round2(0.30 × 2 × (1e6/12) / 1000) = 50',
        minimax_output_per_1k: minimaxOut,
        formula_check_minimax_out: 'round2(1.20 × 2 × (1e6/12) / 1000) = 200',
        free: 0,
      },
    },
    null,
    2,
  ),
);
