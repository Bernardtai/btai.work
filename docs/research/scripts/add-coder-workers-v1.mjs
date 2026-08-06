#!/usr/bin/env node
/**
 * Add 5 OpenRouter coding models as developer workers (2026-07-29):
 *
 * 1) developer.intern.north-mini-code-free — Cohere North Mini Code :free (0 Credits)
 * 2) developer.mid.kat-coder-air-v2.5 — KAT-Coder-Air V2.5 (budget agentic)
 * 3) developer.mid.qwen3-coder-next — Qwen3 Coder Next (open MoE coding agent)
 * 4) developer.mid.kimi-k2.7-code — Kimi K2.7 Code (multimodal coding + reasoning)
 * 5) developer.senior.gpt-5.2-codex — GPT-5.2-Codex (production SWE / senior)
 *
 * Distinct from:
 *   developer.mid.minimax-m3 — paid mid, multimodal+video, 1M ctx
 *   developer.intern.laguna-s-2.1-free — free strong Terminal-Bench/DeepSWE agent
 *
 * Live OR $/M (2026-07-29 /api/v1/models):
 *   cohere/north-mini-code:free     $0 / $0
 *   kwaipilot/kat-coder-air-v2.5    $0.15 / $0.60
 *   qwen/qwen3-coder-next           $0.18 / $0.90
 *   moonshotai/kimi-k2.7-code       $0.73 / $3.50
 *   openai/gpt-5.2-codex            $1.75 / $14.00
 *
 * Credits (ADR-0008): credits_per_1k = round2(usd_per_m × 2 × (1e6/12) / 1000)
 * Free → intern.zero.
 *
 * Run: node docs/research/scripts/add-coder-workers-v1.mjs
 * Then: node docs/research/scripts/validate-worker-catalog.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const catalogPath = resolve(root, 'plan/worker-catalog.json');
const catalog = JSON.parse(readFileSync(catalogPath, 'utf8'));

const NEW_VERSION = '2026-07-29-add-coder-workers-v1';
const COST_SOURCE = 'openrouter_api_catalog_2026-07-29';

const USD_PER_MILLION_CREDITS = 12;
const CREDITS_PER_USD = 1_000_000 / USD_PER_MILLION_CREDITS;
const MARKUP = 2;
const FORMULA_1K =
  'credits_per_1k = round2(usd_per_m × 2 × (1_000_000/12) / 1000); basis = max-cost provider';

function round2(n) {
  return Math.round(n * 100) / 100;
}
function creditsPer1kFromUsdPerM(usdPerM) {
  return round2((usdPerM * MARKUP * CREDITS_PER_USD) / 1000);
}

const BASE_PROMPT =
  "Follow the user's input language and reply in the same language. " +
  'Organize answers with clear structure (headings, lists, sections). ' +
  'Never invent model or provider names. Flag uncertainty briefly.';

function textConfigSchema(maxOut, tempDefault = 0.3) {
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
      default: tempDefault,
      user_visible: false,
      admin_editable: true,
    },
  };
}

/** @type {Array<{
 *  workerId: string,
 *  lmKey: string,
 *  providerModel: string,
 *  logical: string,
 *  tier: 'intern'|'mid'|'senior',
 *  usdIn: number,
 *  usdOut: number,
 *  cacheRead?: number,
 *  ctx: number,
 *  maxOut: number,
 *  vision: boolean,
 *  thinking: boolean,
 *  structured: boolean,
 *  toolUse: boolean,
 *  inputMods: string[],
 *  displayModel: string,
 *  csvRef: string,
 *  person: { en: string, tw: string, cn: string },
 *  specialties: string[],
 *  searchTags: string[],
 *  basePromptExtra: string,
 *  description: string,
 *  notes: string,
 *  pricingClass: string,
 *  routeNote: string,
 *  sortOrder: number,
 *  featured?: boolean,
 *  productTier?: string,
 *  priceProfileKey: string,
 *  routeTier: string,
 * }>} */
const MODELS = [
  {
    workerId: 'developer.intern.north-mini-code-free',
    lmKey: 'lm.north-mini-code-free',
    providerModel: 'cohere/north-mini-code:free',
    logical: 'north-mini-code-free',
    tier: 'intern',
    usdIn: 0,
    usdOut: 0,
    ctx: 256000,
    maxOut: 64000,
    vision: false,
    thinking: true,
    structured: false,
    toolUse: true,
    inputMods: ['text'],
    displayModel: 'North Mini Code (free)',
    csvRef: 'text_to_text / free / Cohere North Mini Code',
    person: {
      en: 'Intern North',
      tw: '實習生北迷',
      cn: '实习生北迷',
    },
    specialties: [
      '0 Credits 輕量快速編碼草稿',
      '小型 agentic 試作（MoE 3B active）',
      '短迭代腳本／單元修復試跑',
    ],
    searchTags: [
      'intern',
      'free',
      'coding',
      'agentic',
      'lightweight',
      'fast',
      'moe',
      'cohere',
      'tool-use',
      'zero-credits',
      'planning:use-for-free-lightweight-coding',
      'planning:not-for-paid-production-reliability',
      'planning:prefer-laguna-when-stronger-swe-needed',
    ],
    basePromptExtra:
      'Prefer short actionable coding drafts, diffs, and quick verification steps. Keep scope small for lightweight free-tier agentic coding. Do not invent APIs or file contents. Note free-tier rate limits; for stronger SWE-bench-class free agentic coding prefer the Laguna intern, for paid production prefer a mid/senior developer.',
    description:
      '選用時機：0 Credits、需要輕量／快速編碼草稿、小型腳本或短迭代修復試作時（Cohere North Mini Code：30B MoE／約 3B active）。擅長短回合工具呼叫與快速試稿。不適合：需要更強 Terminal-Bench／DeepSWE 類免費 agent（用實習生拉古娜）、付費生產級可靠長程工程（用中級／高級開發工程師）、多模態截圖／UI 工程（用 Kimi Code 或 MiniMax M3）、或一般文案（用實習生文員）。注意：免費層有 rate limit 與可能的訓練用途；勿當付費 SLA。',
    notes:
      'OR free only. Lightweight coding intern (30B/3B MoE) — distinct from developer.intern.laguna-s-2.1-free (stronger free SWE agent) and paid mid/senior developers. Free-tier rate limits + possible training use of I/O.',
    pricingClass: 'or_free_only',
    routeNote:
      'OR :free only. 30B MoE (~3B active); 256k ctx / 64k max out. Lightweight agentic coding intern. Product intern.zero.',
    sortOrder: 46,
    productTier: 'intern',
    priceProfileKey: 'intern_zero',
    routeTier: 'intern',
  },
  {
    workerId: 'developer.mid.kat-coder-air-v2.5',
    lmKey: 'lm.kat-coder-air-v2.5',
    providerModel: 'kwaipilot/kat-coder-air-v2.5',
    logical: 'kat-coder-air-v2.5',
    tier: 'mid',
    usdIn: 0.15,
    usdOut: 0.6,
    cacheRead: 0.03,
    ctx: 256000,
    maxOut: 80000,
    vision: false,
    thinking: false,
    structured: true,
    toolUse: true,
    inputMods: ['text'],
    displayModel: 'KAT-Coder-Air V2.5',
    csvRef: 'text_to_text / mid / Kwaipilot KAT-Coder-Air V2.5',
    person: {
      en: 'Mr Kat',
      tw: '凱特',
      cn: '凯特',
    },
    specialties: [
      '低成本整包 issue／工作流 agentic',
      '自主定位與跨檔修改',
      '高吞吐編碼任務',
    ],
    searchTags: [
      'coding',
      'agentic',
      'budget',
      'issue-handoff',
      'workflow',
      'tool-use',
      'mid',
      'kwaipilot',
      'planning:use-for-budget-agentic-coding',
      'planning:not-for-multimodal-or-top-swe',
    ],
    basePromptExtra:
      'Prefer actionable plans, diffs, and tool-call oriented steps for handing off whole issues or business workflows. Keep milestones, file touch lists, and verification checklists. Do not invent APIs or file contents. Flag when multimodal evidence or senior SWE quality is required instead.',
    description:
      '選用時機：需要低成本把整包 issue／業務工作流交給 agent 自主定位與修改、或高吞吐編碼任務時（約 $0.15/$0.60 per M）。擅長文字 repo／issue handoff。不適合：截圖／UI／影片脈絡（用 Kimi Code 或 MiniMax M3）、最高生產級 SWE／長程獨立工程（用高級 Codex）、0 Credits 試稿（用編碼實習生）、或只要短 brief（用初級研究員）。',
    notes:
      'OR-only. Budget mid agentic coder — cheapest paid coding specialist vs MiniMax/Kimi/Qwen/Codex. Text-only; no vision. Distinct specialty: whole-issue/workflow handoff at low cost.',
    pricingClass: 'or_list_x2',
    routeNote:
      'OR kwaipilot/kat-coder-air-v2.5 only. 256k ctx / 80k max out. Flagship-level agentic coding at budget mid rates.',
    sortOrder: 47,
    priceProfileKey: 'text_fast',
    routeTier: 'standard',
  },
  {
    workerId: 'developer.mid.qwen3-coder-next',
    lmKey: 'lm.qwen3-coder-next',
    providerModel: 'qwen/qwen3-coder-next',
    logical: 'qwen3-coder-next',
    tier: 'mid',
    usdIn: 0.18,
    usdOut: 0.9,
    cacheRead: 0.036,
    ctx: 262144,
    maxOut: 64000,
    vision: false,
    thinking: false,
    structured: true,
    toolUse: true,
    inputMods: ['text'],
    displayModel: 'Qwen3 Coder Next',
    csvRef: 'text_to_text / mid / Qwen3 Coder Next',
    person: {
      en: 'Ms Next',
      tw: '阿問',
      cn: '阿问',
    },
    specialties: [
      '開源 MoE 編碼代理工作流',
      '本地／IDE 風格開發迭代',
      '成本效率型 repo 任務',
    ],
    searchTags: [
      'coding',
      'agentic',
      'open-weight',
      'moe',
      'qwen',
      'local-dev',
      'tool-use',
      'mid',
      'planning:use-for-open-moe-coding-agent',
      'planning:not-for-multimodal-or-top-swe',
    ],
    basePromptExtra:
      'Prefer coding-agent style plans suited to local/IDE development workflows: clear diffs, test commands, and incremental milestones. Sparse MoE efficiency — stay concise. Do not invent APIs or file contents. Escalate to multimodal or senior Codex when quality/context demands it.',
    description:
      '選用時機：需要開源 MoE 編碼代理、本地／IDE 風格開發迭代、或成本效率型 repo 任務時（80B／約 3B active；約 $0.18/$0.90 per M）。擅長 agent 工作流與結構化輸出。不適合：多模態圖／影工程（用 MiniMax M3／Kimi Code）、整包最低價 issue handoff（用 KAT-Coder-Air）、生產級最高 SWE（用高級 Codex）、或 0 Credits 試稿（用編碼實習生）。',
    notes:
      'OR-only. Open-weight MoE coding-agent mid — distinct from KAT (cheaper issue handoff) and Kimi (vision+reasoning coding). Text-only 262k ctx.',
    pricingClass: 'or_list_x2',
    routeNote:
      'OR qwen/qwen3-coder-next only. 80B MoE (~3B active); 262k ctx / 64k max out. Optimized for coding agents and local-dev workflows.',
    sortOrder: 48,
    priceProfileKey: 'text_fast',
    routeTier: 'standard',
  },
  {
    workerId: 'developer.mid.kimi-k2.7-code',
    lmKey: 'lm.kimi-k2.7-code',
    providerModel: 'moonshotai/kimi-k2.7-code',
    logical: 'kimi-k2.7-code',
    tier: 'mid',
    usdIn: 0.73,
    usdOut: 3.5,
    cacheRead: 0.15,
    ctx: 262144,
    maxOut: 262144,
    vision: true,
    thinking: true,
    structured: true,
    toolUse: true,
    inputMods: ['text', 'image'],
    displayModel: 'Kimi K2.7 Code',
    csvRef: 'text_image_to_text / mid / MoonshotAI Kimi K2.7 Code',
    person: {
      en: 'Mr Kimi',
      tw: '可米',
      cn: '可米',
    },
    specialties: [
      '多模態（截圖／UI）端到端編碼',
      '長上下文可靠程式任務',
      '推理＋工具並行編碼',
    ],
    searchTags: [
      'coding',
      'agentic',
      'multimodal',
      'vision',
      'reasoning',
      'long-context',
      'tool-use',
      'mid',
      'moonshot',
      'kimi',
      'planning:use-for-multimodal-coding',
      'planning:not-for-video-or-1m-ctx',
      'planning:prefer-codex-for-top-swe',
    ],
    basePromptExtra:
      'Prefer end-to-end coding plans that use screenshots/UI evidence when provided. Keep long-context milestones, diffs, and verification steps. Use reasoning when helpful; do not invent visual details or APIs. Escalate to MiniMax when video or 1M context is needed; escalate to senior Codex for top production SWE.',
    description:
      '選用時機：需要截圖／UI 等多模態脈絡下的端到端編碼、長上下文可靠程式任務、或推理＋工具並行時（262k；約 $0.73/$3.50 per M）。擅長視覺證據＋編碼交付。不適合：影片脈絡或 1M 超長 repo（用 MiniMax M3）、最低成本 agentic handoff（用 KAT／Qwen）、生產級最高 SWE 長程獨立工程（用高級 Codex）、或 0 Credits 試稿（用編碼實習生）。注意：非 Kimi K2.6 通用／OCR 包裝——專職 coding。',
    notes:
      'OR-only. Coding-specialist Kimi (not lm.kimi-k2.6 OCR/general). Mid multimodal text+image; higher rate than MiniMax but no video / smaller ctx than 1M. Distinct from senior Codex.',
    pricingClass: 'or_list_x2',
    routeNote:
      'OR moonshotai/kimi-k2.7-code only. Multimodal MoE coding specialist; 262k ctx / up to 262k max out. Reasoning + tools + structured outputs.',
    sortOrder: 49,
    priceProfileKey: 'text_fast',
    routeTier: 'standard',
  },
  {
    workerId: 'developer.senior.gpt-5.2-codex',
    lmKey: 'lm.gpt-5.2-codex',
    providerModel: 'openai/gpt-5.2-codex',
    logical: 'gpt-5.2-codex',
    tier: 'senior',
    usdIn: 1.75,
    usdOut: 14,
    cacheRead: 0.175,
    ctx: 400000,
    maxOut: 128000,
    vision: true,
    thinking: true,
    structured: true,
    toolUse: true,
    inputMods: ['text', 'image'],
    displayModel: 'GPT-5.2-Codex',
    csvRef: 'text_image_to_text / senior / OpenAI GPT-5.2-Codex',
    person: {
      en: 'Ms Codex',
      tw: '碼典',
      cn: '码典',
    },
    specialties: [
      '生產級 SWE／軟體工程交付',
      '長程獨立工程任務',
      '互動開發＋複雜重構',
    ],
    searchTags: [
      'coding',
      'agentic',
      'senior',
      'swe',
      'production',
      'codex',
      'openai',
      'multimodal',
      'reasoning',
      'long-context',
      'tool-use',
      'planning:use-for-production-swe',
      'planning:not-for-budget-or-free-drafts',
    ],
    basePromptExtra:
      'Act as a senior software engineer: production-quality plans, careful refactors, risk notes, and verification. Suitable for interactive sessions and long independent engineering tasks. Use multimodal evidence when provided. Do not invent APIs or file contents. Prefer clarity and correctness over brevity.',
    description:
      '選用時機：需要生產級軟體工程交付、長程獨立工程任務、複雜重構、或互動開發高品質輸出時（400k 上下文；約 $1.75/$14 per M）。擅長 SWE 工作流與推理。不適合：預算敏感大量吞吐（用 KAT／Qwen／MiniMax）、0 Credits 試稿（用編碼實習生）、或只要快速短 brief。成本明顯高於中級開發工程師——僅在品質／複雜度值得時選用。',
    notes:
      'OR-only. Senior Codex packaging — highest coding tier vs mid MiniMax/Kimi/KAT/Qwen and free interns. Multimodal text+image; 400k ctx. Expensive output rate.',
    pricingClass: 'or_list_x2',
    routeNote:
      'OR openai/gpt-5.2-codex only. 400k ctx / 128k max out. Upgraded Codex for interactive + long independent SWE tasks. Reasoning effort supported.',
    sortOrder: 50,
    featured: true,
    priceProfileKey: 'text_fast',
    routeTier: 'premium',
  },
];

const WORKER_IDS = MODELS.map((m) => m.workerId);
const LM_KEYS = MODELS.map((m) => m.lmKey);
const RC_KEYS = MODELS.flatMap((m) =>
  m.usdIn === 0 && m.usdOut === 0
    ? []
    : [`text.${m.logical}.input`, `text.${m.logical}.output`],
);

// Idempotent
catalog.workers = catalog.workers.filter((w) => !WORKER_IDS.includes(w.id));
for (const key of LM_KEYS) delete catalog.model_routes[key];
for (const key of RC_KEYS) delete catalog.rate_cards[key];

const researchRows = [];

for (const m of MODELS) {
  const isFree = m.usdIn === 0 && m.usdOut === 0;
  const creditsIn = isFree ? 0 : creditsPer1kFromUsdPerM(m.usdIn);
  const creditsOut = isFree ? 0 : creditsPer1kFromUsdPerM(m.usdOut);
  const rcIn = `text.${m.logical}.input`;
  const rcOut = `text.${m.logical}.output`;
  const rateCardIds = isFree ? ['intern.zero'] : [rcIn, rcOut];

  if (!isFree) {
    catalog.rate_cards[rcIn] = {
      unit: 'token',
      credits_per_unit_block: creditsIn,
      unit_block_size: 1000,
      markup_baked_in: true,
      basis: 'max_provider_cost_x2',
      provisional: false,
      note: `${m.displayModel} $${m.usdIn}/M prompt → ${creditsIn} Credits / 1k tokens (ADR-0008 2×; OR live 2026-07-29)`,
      formula: FORMULA_1K,
      cost_basis_usd_per_m: m.usdIn,
    };
    catalog.rate_cards[rcOut] = {
      unit: 'token',
      credits_per_unit_block: creditsOut,
      unit_block_size: 1000,
      markup_baked_in: true,
      basis: 'max_provider_cost_x2',
      provisional: false,
      note: `${m.displayModel} $${m.usdOut}/M completion → ${creditsOut} Credits / 1k tokens (ADR-0008 2×; OR live 2026-07-29)`,
      formula: FORMULA_1K,
      cost_basis_usd_per_m: m.usdOut,
    };
  }

  const binding = {
    provider: 'openrouter',
    provider_model_id: m.providerModel,
    priority: 1,
    cost_basis_usd_per_m_prompt: m.usdIn,
    cost_basis_usd_per_m_completion: m.usdOut,
    cost_basis_provisional: false,
    cost_basis_source: COST_SOURCE,
  };
  if (isFree) binding.cost_basis_usd = 0;
  if (m.cacheRead != null) binding.cost_basis_usd_per_m_cache_read = m.cacheRead;

  catalog.model_routes[m.lmKey] = {
    runware_model_id: m.providerModel,
    capability: 'text',
    csv_ref: m.csvRef,
    logical_model_id: m.logical,
    context_window: m.ctx,
    bindings: [binding],
    rate_card_ids: rateCardIds,
    abilities: {
      vision: m.vision,
      thinking: m.thinking,
      structured_output: m.structured,
      tool_use: m.toolUse,
      input_modalities: m.inputMods,
      output_modalities: ['text'],
      options: {
        max_output_tokens: m.maxOut,
        temperature_default: m.tier === 'intern' ? 0.3 : m.tier === 'senior' ? 0.2 : 0.3,
        thinking_budget: null,
      },
    },
    config_schema: textConfigSchema(
      m.maxOut,
      m.tier === 'senior' ? 0.2 : 0.3,
    ),
    search_tags: m.searchTags.filter((t) => !t.startsWith('planning:')),
    display_name: m.displayModel,
    multi_provider: false,
    providers: ['openrouter'],
    pricing_class: m.pricingClass,
    note: m.routeNote,
  };

  const roleTitle =
    m.tier === 'intern'
      ? '實習生開發工程師'
      : m.tier === 'senior'
        ? '高級開發工程師'
        : '中級開發工程師';
  const roleTitleEn =
    m.tier === 'intern'
      ? 'Intern Developer'
      : m.tier === 'senior'
        ? 'Senior Developer'
        : 'Mid Developer';
  const displayName =
    m.tier === 'intern'
      ? '實習生開發工程師'
      : m.tier === 'senior'
        ? '高級開發工程師'
        : '開發工程師';
  const displayNameEn =
    m.tier === 'intern'
      ? 'Intern Developer'
      : m.tier === 'senior'
        ? 'Senior Developer'
        : 'Developer';

  const worker = {
    id: m.workerId,
    tier: m.tier,
    modality: 'text',
    display_name: displayName,
    display_name_en: displayNameEn,
    output_type: 'markdown',
    model_route: m.lmKey,
    logical_model_id: m.logical,
    runware_model_id: m.providerModel,
    price_profile_key: m.priceProfileKey,
    route_tier: m.routeTier,
    catalog_tier: 'base_model',
    ...(m.productTier ? { product_tier: m.productTier } : {}),
    executable: true,
    internal_steps: null,
    v0_roster: false,
    person_name: m.person.en,
    person_name_zh: m.person.tw,
    person_name_zh_cn: m.person.cn,
    person_names: {
      en: m.person.en,
      'zh-TW': m.person.tw,
      'zh-CN': m.person.cn,
    },
    role_title: roleTitle,
    role_title_en: roleTitleEn,
    role_family: 'developer',
    role_family_zh: '開發工程師',
    specialties: m.specialties,
    specialty_tags: m.specialties,
    context_window: m.ctx,
    rate_unit: 'token',
    official_crews: [],
    edit_crew_pool: true,
    bindings: [binding],
    rate_card_ids: rateCardIds,
    search_tags: m.searchTags,
    base_prompt: `${BASE_PROMPT} ${m.basePromptExtra}`,
    description: m.description,
    model_display_name: m.displayModel,
    input_modalities: m.inputMods,
    output_modalities: ['text'],
    visibility: 'public',
    sort_order: m.sortOrder,
    featured: Boolean(m.featured),
    status: 'active',
    legacy_ids: [],
    identity_note:
      'Worker unique key = role packaging + single logical model; tier/job title are attributes, not unique keys.',
    abilities: catalog.model_routes[m.lmKey].abilities,
    pricing_class: m.pricingClass,
    notes: m.notes,
  };

  catalog.workers.push(worker);

  researchRows.push({
    worker_id: m.workerId,
    model_route: m.lmKey,
    provider_model_id: m.providerModel,
    tier: m.tier,
    usd_per_m_prompt: m.usdIn,
    usd_per_m_completion: m.usdOut,
    credits_per_1k_input: creditsIn,
    credits_per_1k_output: creditsOut,
    context_window: m.ctx,
    max_output_tokens: m.maxOut,
    rate_card_ids: rateCardIds,
    specialties: m.specialties,
  });
}

catalog.catalog_version = NEW_VERSION;
catalog.provider_note = `${NEW_VERSION}: Added 5 OpenRouter coding developers — north-mini-code:free (intern), kat-coder-air-v2.5 / qwen3-coder-next / kimi-k2.7-code (mid specialties), gpt-5.2-codex (senior). ADR-0008 2× live OR rates; free→intern.zero. Distinct from minimax-m3 + laguna-s-2.1-free.`;

if (catalog.pricing_research) {
  catalog.pricing_research.fetched_at = '2026-07-29';
  catalog.pricing_research.free_model_notes = [
    ...(catalog.pricing_research.free_model_notes || []),
    'Added OR-only free: cohere/north-mini-code:free (developer.intern lightweight coding; distinct from Laguna SWE-strong free).',
  ];
  catalog.pricing_research.add_coder_workers_v1 = {
    catalog_version: NEW_VERSION,
    workers: researchRows,
    caveats: [
      'One logical model → one worker; specialties differentiated for AI planning',
      'North Mini free ≠ Laguna free (lightweight vs stronger SWE agent)',
      'Kimi K2.7 Code ≠ existing lm.kimi-k2.6 (OCR/general)',
      'Codex senior expensive output ($14/M → 2333.33 Credits/1k)',
      'OR-only bindings (no Runware dual-bind for these five)',
    ],
  };
}

writeFileSync(catalogPath, `${JSON.stringify(catalog, null, 2)}\n`);

console.log(
  JSON.stringify(
    {
      catalog_version: NEW_VERSION,
      workers: catalog.workers.length,
      added: researchRows.map((r) => ({
        id: r.worker_id,
        tier: r.tier,
        usd: [r.usd_per_m_prompt, r.usd_per_m_completion],
        credits_1k: [r.credits_per_1k_input, r.credits_per_1k_output],
        ctx: r.context_window,
      })),
    },
    null,
    2,
  ),
);
