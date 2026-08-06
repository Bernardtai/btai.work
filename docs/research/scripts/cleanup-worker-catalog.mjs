#!/usr/bin/env node
/**
 * One-shot catalog cleanup (2026-07-29):
 * - Remove paid models wrongly packaged as intern (DeepSeek, Qwen)
 * - Add a few true OpenRouter :free models as intern workers
 * - Clarify Gemma dual: OR free + RW paid (not dual-$0)
 * - Bump catalog_version
 *
 * Run: node docs/research/scripts/cleanup-worker-catalog.mjs
 * Then: node docs/research/scripts/enrich-worker-catalog.mjs
 *       node docs/research/scripts/validate-worker-catalog.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const catalogPath = resolve(root, 'plan/worker-catalog.json');
const catalog = JSON.parse(readFileSync(catalogPath, 'utf8'));

const REMOVE_WORKER_IDS = new Set([
  'clerk.intern.deepseek-v4-flash',
  'clerk.intern.qwen3.5-35b-a3b',
]);
const REMOVE_ROUTES = new Set(['lm.qwen3.5-35b-a3b']);

const CONFIG_SCHEMA_TEXT = {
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
    max: 8192,
    default: 4096,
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

function makeFreeRoute({
  logical_model_id,
  display_name,
  or_id,
  context_window,
  vision,
  csv_ref,
}) {
  const input = vision ? ['image', 'text', 'video'] : ['text'];
  return {
    runware_model_id: or_id,
    capability: 'text',
    csv_ref,
    logical_model_id,
    context_window,
    bindings: [
      {
        provider: 'openrouter',
        provider_model_id: or_id,
        priority: 1,
        cost_basis_usd: 0,
        cost_basis_usd_per_m_prompt: 0,
        cost_basis_usd_per_m_completion: 0,
        cost_basis_provisional: false,
        cost_basis_source: 'openrouter_api_pending_enrich',
      },
    ],
    rate_card_ids: ['intern.zero'],
    abilities: {
      vision: !!vision,
      thinking: false,
      structured_output: true,
      tool_use: false,
      input_modalities: input,
      output_modalities: ['text'],
      options: {
        max_output_tokens: 8192,
        temperature_default: 0.7,
        thinking_budget: null,
      },
    },
    config_schema: structuredClone(CONFIG_SCHEMA_TEXT),
    search_tags: ['free', 'intern', 'openrouter', ...(vision ? ['vision'] : ['text'])],
    provider_cost_hint: {
      openrouter: {
        prompt_per_m: 0,
        completion_per_m: 0,
        source: 'openrouter_free_tier',
      },
    },
    display_name,
    note: 'OpenRouter :free ($0/$0). No matching Runware free AIR — OR-only binding.',
    pricing_class: 'provider_free',
  };
}

function makeInternWorker({
  id,
  person,
  logical_model_id,
  model_route,
  or_id,
  display_model,
  specialties,
  sort_order,
  vision,
  description,
}) {
  const input = vision ? ['image', 'text', 'video'] : ['text'];
  return {
    id,
    legacy_ids: [],
    tier: 'intern',
    modality: 'text',
    display_name: '實習生文員',
    display_name_en: 'Intern Clerk',
    output_type: 'markdown',
    model_route,
    logical_model_id,
    runware_model_id: or_id,
    price_profile_key: 'intern_zero',
    route_tier: 'intern',
    catalog_tier: 'base_model',
    product_tier: 'intern',
    executable: true,
    internal_steps: null,
    v0_roster: true,
    person_name: person.en,
    person_name_zh: person['zh-TW'],
    person_name_zh_cn: person['zh-CN'],
    person_names: person,
    role_title: '實習生文員',
    role_title_en: 'Intern Clerk',
    specialties,
    specialty_tags: specialties,
    context_window: null,
    rate_unit: 'token',
    official_crews: [],
    edit_crew_pool: true,
    bindings: [
      {
        provider: 'openrouter',
        provider_model_id: or_id,
        priority: 1,
        cost_basis_usd: 0,
        cost_basis_usd_per_m_prompt: 0,
        cost_basis_usd_per_m_completion: 0,
        cost_basis_provisional: false,
        cost_basis_source: 'openrouter_api_pending_enrich',
      },
    ],
    rate_card_ids: ['intern.zero'],
    search_tags: ['intern', 'clerk', 'free', 'openrouter', 'draft', 'zh-en'],
    base_prompt:
      "Follow the user's input language and reply in the same language. Organize and provide detailed, structural answers (use headings, lists, or sections as appropriate). Never invent model or provider names. Flag uncertainty briefly. As a clerk, prefer clear drafts and checklists when helpful.",
    role_family: 'clerk',
    role_family_zh: '文書助手',
    input_modalities: input,
    output_modalities: ['text'],
    visibility: 'public',
    sort_order,
    featured: true,
    status: 'active',
    description,
    notes:
      'True OpenRouter free tier ($0/$0). Product intern.zero. Not dual-bound — no free Runware AIR.',
    pricing_class: 'provider_free',
    identity_note:
      'Worker unique key = role packaging + single logical model; tier/job title are attributes, not unique keys.',
    model_display_name: display_model,
    abilities: {
      vision: !!vision,
      thinking: false,
      structured_output: true,
      tool_use: false,
      input_modalities: input,
      output_modalities: ['text'],
      options: {
        max_output_tokens: 8192,
        temperature_default: 0.7,
        thinking_budget: null,
      },
    },
  };
}

// --- Remove wrong intern / orphan route ---
const before = catalog.workers.length;
catalog.workers = catalog.workers.filter((w) => !REMOVE_WORKER_IDS.has(w.id));
for (const routeId of REMOVE_ROUTES) {
  delete catalog.model_routes[routeId];
}

// --- Clarify Gemma (only dual with OR free tier) ---
const gemmaRoute = catalog.model_routes['lm.gemma-4-31b-it-free'];
if (gemmaRoute) {
  gemmaRoute.pricing_class = 'or_free_rw_paid';
  gemmaRoute.note =
    'OpenRouter :free ($0/$0) + Runware google:gemma@4-31b (paid). Prefer OR for $0; product intern.zero. Do NOT label as dual-$0 free.';
  gemmaRoute.csv_ref =
    'text_image_to_text / free-tier OR + paid RW / 實習生 — Gemma 4 31B';
}
const gemmaWorker = catalog.workers.find((w) => w.id === 'clerk.intern.gemma-4-31b-it-free');
if (gemmaWorker) {
  gemmaWorker.pricing_class = 'or_free_rw_paid';
  gemmaWorker.description =
    '實習生文員（Gemma 4 31B）。OpenRouter 為 :free（$0）；Runware 同邏輯模型有價。產品 0 Credits；勿稱雙端免費。';
  gemmaWorker.notes =
    'OR free primary; RW binding paid (failover/admin). Product intern.zero — not absorbed paid-only packaging.';
  gemmaWorker.search_tags = [
    ...new Set([...(gemmaWorker.search_tags || []), 'or-free', 'rw-paid-failover']),
  ].filter((t) => t !== 'free' || true);
}

// --- Clarify DeepSeek route: paid ---
const deepseekRoute = catalog.model_routes['lm.deepseek-v4-flash'];
if (deepseekRoute) {
  deepseekRoute.pricing_class = 'paid';
  deepseekRoute.note =
    'PAID on both providers (OR ~$0.14/$0.28 per M). Context 1,048,576 from OpenRouter. Not free; junior rate cards apply.';
}

// --- intern.zero rate card note ---
if (catalog.rate_cards?.['intern.zero']) {
  catalog.rate_cards['intern.zero'].note =
    '0 Credits only when primary provider cost is $0 (true free tier), or documented promotional packaging. Never imply the underlying model is free if provider USD > 0.';
  catalog.rate_cards['intern.zero'].basis = 'free_provider';
}

// --- Add new free routes + workers (OR-only; no RW free peer) ---
const NEW_FREE = [
  {
    route_id: 'lm.gemma-4-26b-a4b-it-free',
    route: makeFreeRoute({
      logical_model_id: 'gemma-4-26b-a4b-it-free',
      display_name: 'Gemma 4 26B A4B (free)',
      or_id: 'google/gemma-4-26b-a4b-it:free',
      context_window: 262144,
      vision: true,
      csv_ref: 'text_image_to_text / free / OpenRouter Gemma 4 26B A4B',
    }),
    worker: makeInternWorker({
      id: 'clerk.intern.gemma-4-26b-a4b-it-free',
      person: { en: 'Intern Gem', 'zh-TW': '實習生珍', 'zh-CN': '实习生珍' },
      logical_model_id: 'gemma-4-26b-a4b-it-free',
      model_route: 'lm.gemma-4-26b-a4b-it-free',
      or_id: 'google/gemma-4-26b-a4b-it:free',
      display_model: 'Gemma 4 26B A4B (free)',
      specialties: ['免費 vision 草稿', '輕量多模態', '實驗 prompt'],
      sort_order: 10,
      vision: true,
      description:
        '實習生文員（Gemma 4 26B A4B free）。OpenRouter $0/$0；Runware 無對應 free AIR（OR-only）。',
    }),
  },
  {
    route_id: 'lm.nemotron-3-nano-omni-free',
    route: makeFreeRoute({
      logical_model_id: 'nemotron-3-nano-omni-free',
      display_name: 'Nemotron 3 Nano Omni (free)',
      or_id: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
      context_window: 256000,
      vision: true,
      csv_ref: 'text_image_to_text / free / OpenRouter Nemotron 3 Nano Omni',
    }),
    worker: makeInternWorker({
      id: 'clerk.intern.nemotron-3-nano-omni-free',
      person: { en: 'Intern Neo', 'zh-TW': '實習生霓', 'zh-CN': '实习生霓' },
      logical_model_id: 'nemotron-3-nano-omni-free',
      model_route: 'lm.nemotron-3-nano-omni-free',
      or_id: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
      display_model: 'Nemotron 3 Nano Omni (free)',
      specialties: ['免費 vision', '低延遲草稿', '推理試用'],
      sort_order: 11,
      vision: true,
      description:
        '實習生文員（Nemotron 3 Nano Omni free）。OpenRouter $0/$0；無 Runware free 對應（OR-only）。',
    }),
  },
  {
    route_id: 'lm.gpt-oss-20b-free',
    route: makeFreeRoute({
      logical_model_id: 'gpt-oss-20b-free',
      display_name: 'gpt-oss-20b (free)',
      or_id: 'openai/gpt-oss-20b:free',
      context_window: 131072,
      vision: false,
      csv_ref: 'text_image_to_text / free / OpenRouter gpt-oss-20b',
    }),
    worker: makeInternWorker({
      id: 'clerk.intern.gpt-oss-20b-free',
      person: { en: 'Intern Oss', 'zh-TW': '實習生奧', 'zh-CN': '实习生奥' },
      logical_model_id: 'gpt-oss-20b-free',
      model_route: 'lm.gpt-oss-20b-free',
      or_id: 'openai/gpt-oss-20b:free',
      display_model: 'gpt-oss-20b (free)',
      specialties: ['免費文字草稿', '快速 chat', '開源權重線'],
      sort_order: 12,
      vision: false,
      description:
        '實習生文員（gpt-oss-20b free）。OpenRouter $0/$0；Runware 僅有 gpt-oss-120b 且 textInference 不可用（OR-only）。',
    }),
  },
];

for (const item of NEW_FREE) {
  if (!catalog.model_routes[item.route_id]) {
    catalog.model_routes[item.route_id] = item.route;
  }
  if (!catalog.workers.some((w) => w.id === item.worker.id)) {
    catalog.workers.push(item.worker);
  }
}

// Stable sort: keep existing order preference by sort_order then id
catalog.workers.sort((a, b) => {
  const sa = a.sort_order ?? 999;
  const sb = b.sort_order ?? 999;
  if (sa !== sb) return sa - sb;
  return String(a.id).localeCompare(String(b.id));
});

catalog.v0_roster_ids = [
  'quality_inspector.junior.deepseek-v4-flash',
  'writer.mid.gemini-3.5-flash-lite',
  'graphic_designer.junior.seedream-5.0-lite',
  'image_editor.mid.riverflow-2.0-fast',
  'animator.mid.seedance-2.0-fast',
  'video_generator.junior.seedance-2.0-mini',
  'voice_actor.junior.grok-stt-1.0',
  'format_converter.utility.utility-local',
  'clerk.intern.gemma-4-31b-it-free',
  'clerk.intern.gemma-4-26b-a4b-it-free',
  'clerk.intern.nemotron-3-nano-omni-free',
  'clerk.intern.gpt-oss-20b-free',
];
catalog.v0_roster_count = catalog.v0_roster_ids.length;

catalog.catalog_version = '2026-07-29-catalog-cleanup-v2';
catalog.provider_note =
  '2026-07-29 catalog-cleanup-v2: Removed paid-as-intern DeepSeek/Qwen. ' +
  'Interns = true OR :free only (Gemma 31B dual OR-free+RW-paid; Gemma 26B / Nemotron Omni / gpt-oss-20b OR-only). ' +
  'DeepSeek V4 Flash remains paid junior ($0.14/$0.28). No dual-$0 text model on Runware as of live checks.';

if (catalog.pricing_research) {
  catalog.pricing_research.fetched_at = '2026-07-29';
  catalog.pricing_research.free_model_notes = [
    'No text model is $0 on both OpenRouter and Runware (live 2026-07-29).',
    'Only dual with free tier: lm.gemma-4-31b-it-free (OR :free + RW google:gemma@4-31b paid).',
    'Added OR-only free: gemma-4-26b-a4b-it:free, nemotron-3-nano-omni:free, gpt-oss-20b:free.',
    'Removed clerk.intern.deepseek-v4-flash and clerk.intern.qwen3.5-35b-a3b (paid providers, misleading intern packaging).',
  ];
  catalog.pricing_research.dual_provider_notes = [
    'DeepSeek V4 Flash: PAID OR $0.14/$0.28 + RW deepseek:v4@flash (~$0.076/$0.153) — not free',
    'Kimi K2.6: OR + RW (RW max-cost)',
    'Gemma 4 31B: OR free + RW paid; product intern.zero; not dual-$0',
    'Gemini 3.1 Pro: OR + RW',
    'Riverflow 2.0 Fast: RW + OR image',
    'NOT dual free: all other OR :free models lack Runware free AIR',
  ];
}

writeFileSync(catalogPath, `${JSON.stringify(catalog, null, 2)}\n`);
console.log(
  JSON.stringify(
    {
      catalog_version: catalog.catalog_version,
      removed_workers: [...REMOVE_WORKER_IDS],
      removed_routes: [...REMOVE_ROUTES],
      workers_before: before,
      workers_after: catalog.workers.length,
      added: NEW_FREE.map((x) => x.worker.id),
      intern_workers: catalog.workers.filter((w) => w.tier === 'intern').map((w) => w.id),
    },
    null,
    2,
  ),
);
