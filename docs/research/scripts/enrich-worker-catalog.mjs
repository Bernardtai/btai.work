#!/usr/bin/env node
/**
 * Enrich plan/worker-catalog.json from live OpenRouter + research Runware costs.
 * Recalculates rate_cards with locked formula (ADR-0008):
 *   credits = round2(provider_usd × 2 × (1_000_000 / 12) [/ 1000 for tokens])
 * Rate basis = max-cost provider binding for the logical model.
 *
 * Usage: node docs/research/scripts/enrich-worker-catalog.mjs
 * Reads .env OPENROUTER_API_KEY locally; never prints secrets.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '../../..');
const catalogPath = resolve(root, 'plan/worker-catalog.json');

const USD_PER_MILLION_CREDITS = 12;
const CREDITS_PER_USD = 1_000_000 / USD_PER_MILLION_CREDITS;
const MARKUP = 2;

function round2(n) {
  return Math.round(n * 100) / 100;
}

function creditsPer1kFromUsdPerM(usdPerM) {
  return round2((usdPerM * MARKUP * CREDITS_PER_USD) / 1000);
}

function creditsPerUnitFromUsd(usd) {
  return round2(usd * MARKUP * CREDITS_PER_USD);
}

function bindingCostScore(b) {
  const prompt = Number(b.cost_basis_usd_per_m_prompt) || 0;
  const completion = Number(b.cost_basis_usd_per_m_completion) || 0;
  const unit = Number(b.cost_basis_usd_per_unit) || Number(b.cost_basis_usd) || 0;
  if (prompt > 0 || completion > 0) return prompt + completion;
  return unit;
}

function pickMaxCostBinding(bindings) {
  if (!bindings?.length) return null;
  let best = null;
  let bestScore = -1;
  for (const b of bindings) {
    const score = bindingCostScore(b);
    if (score > bestScore) {
      best = b;
      bestScore = score;
    }
  }
  return best;
}

function loadEnv() {
  try {
    const raw = readFileSync(resolve(root, '.env'), 'utf8');
    return Object.fromEntries(
      raw
        .split('\n')
        .filter((l) => l && !l.startsWith('#') && l.includes('='))
        .map((l) => {
          const i = l.indexOf('=');
          return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
        }),
    );
  } catch {
    return {};
  }
}

/** OpenRouter pricing fields are USD per token → convert to $/M */
function perM(tokenPrice) {
  if (tokenPrice == null || tokenPrice === '') return null;
  const n = Number(tokenPrice);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 1_000_000 * 1e6) / 1e6;
}

const RUNWARE_COSTS = {
  'bytedance:seedream@5.0-lite': {
    usd_per_unit: 0.024,
    unit: 'image',
    provisional: false,
    source: 'research_csv_2026-07-26',
  },
  'bytedance:seedream@5.0-pro': {
    usd_per_unit: 0.072,
    unit: 'image',
    provisional: false,
    source: 'research_csv_2026-07-26_midpoint_0.048-0.096',
  },
  'sourceful:riverflow-2.0@fast': {
    usd_per_unit: 0.02,
    unit: 'image',
    provisional: true,
    source: 'runware_playground_est_cheap_tier_2026-07-28',
  },
  'bytedance:seedance@2.0-mini': {
    usd_per_unit: 0.04,
    unit: 'second',
    provisional: true,
    source: 'research_csv_2026-07-26_480p_est',
  },
  'bytedance:seedance@2.0-fast': {
    usd_per_unit: 0.06,
    unit: 'second',
    provisional: false,
    source: 'research_csv_2026-07-26_480p_snow_prototype',
  },
  'klingai:kling-video@o3-pro': {
    usd_per_unit: 0.18,
    unit: 'second',
    provisional: true,
    source: 'research_csv_2026-07-26_est',
  },
};

/**
 * Runware textInference cost basis ($/M) from live includeCost probes (2026-07-28).
 * Used when adding dual-provider text bindings; rate cards still take max across providers.
 */
const RUNWARE_TEXT_COSTS = {
  'deepseek:v4@flash': {
    prompt: 0.076,
    completion: 0.153,
    provisional: true,
    source: 'runware_textInference_includeCost_two_sample_2026-07-28',
  },
  'moonshotai:kimi@k2.6': {
    prompt: 0.9,
    completion: 4.2,
    provisional: true,
    source: 'runware_textInference_includeCost_two_sample_2026-07-28',
  },
  'google:gemma@4-31b': {
    prompt: 0.102,
    completion: 0.297,
    provisional: true,
    source: 'runware_textInference_includeCost_two_sample_2026-07-28',
  },
  'google:gemini@3.1-pro': {
    prompt: 2.0,
    completion: 12.0,
    provisional: false,
    source: 'runware_textInference_costBreakdown_2026-07-28_matches_OR',
  },
};

/** Extra OR chat endpoints (same logical model). */
const EXTRA_OPENROUTER_BINDINGS = {
  'lm.gemini-3.1-pro-preview': [
    {
      provider: 'openrouter',
      provider_model_id: 'google/gemini-3.1-pro-preview-customtools',
      priority: 2,
    },
  ],
};

/**
 * Dual-provider Runware AIRs confirmed via modelSearch + textInference (or image OR).
 * Skip models that appear in modelSearch but fail textInference (e.g. gemini@3.5-flash-lite).
 */
const EXTRA_RUNWARE_BINDINGS = {
  'lm.deepseek-v4-flash': [
    { provider: 'runware', provider_model_id: 'deepseek:v4@flash', priority: 2 },
  ],
  'lm.kimi-k2.6': [
    { provider: 'runware', provider_model_id: 'moonshotai:kimi@k2.6', priority: 2 },
  ],
  'lm.gemma-4-31b-it-free': [
    { provider: 'runware', provider_model_id: 'google:gemma@4-31b', priority: 2 },
  ],
  'lm.gemini-3.1-pro-preview': [
    { provider: 'runware', provider_model_id: 'google:gemini@3.1-pro', priority: 3 },
  ],
};

/** OpenRouter Image API models that match Runware image logical models. */
const EXTRA_OPENROUTER_IMAGE_BINDINGS = {
  'lm.riverflow-2.0-fast': [
    {
      provider: 'openrouter',
      provider_model_id: 'sourceful/riverflow-v2-fast',
      priority: 2,
      cost_basis_usd_per_unit: 0.02,
      cost_basis_usd: 0.02,
      cost_unit: 'image',
      cost_basis_provisional: true,
      cost_basis_source: 'openrouter_images_api_id_live_2026-07-28_price_aligned_runware_est',
    },
  ],
};

const SPECIALTY_PROFILES = new Set([
  'ocr_page',
  'web_search',
  'coding_standard',
  'speech_stt_grok',
  'music_junior',
  'music_senior',
  'video_p_animate',
  'utility_included',
  'intern_zero',
]);

const ROUTE_META = {
  'lm.kling-video-o3-pro': {
    display_name: 'Kling VIDEO O3 Pro',
    display_name_zh: '可靈 VIDEO O3 Pro',
  },
  'lm.grok-stt-1.0': {
    display_name: 'Grok STT 1.0',
    display_name_zh: 'Grok 語音轉寫 1.0',
    logical_model_id: 'grok-stt-1.0',
    deferred: false,
  },
  'tool.local': {
    display_name: 'Local utility tool',
    display_name_zh: '本地工具（無 AI 模型）',
    kind: 'local_tool',
    logical_model_id: null,
    deferred: false,
    note: 'Deterministic local steps (mux/PDF assemble). Not an AI model — no provider bindings.',
  },
};

const BASE_PROMPT =
  "Follow the user's input language and reply in the same language. " +
  'Organize and provide detailed, structural answers (use headings, lists, or sections as appropriate). ' +
  'Never invent model or provider names. Flag uncertainty briefly.';

/** Role-specific copy keyed by role segment of worker id (before first tier). */
const ROLE_COPY = {
  clerk: {
    description: '文書助手：草稿、整理與輕量問答。',
    specialties: ['草稿', '清單', '快速回覆'],
    search_tags: ['clerk', 'draft', 'chat', 'writing'],
    prompt_extra: 'As a clerk, prefer clear drafts and checklists when helpful.',
  },
  writer: {
    description: '作家：長文、章節結構與敘事改寫。',
    specialties: ['長文', '敘事', '改寫'],
    search_tags: ['writer', 'longform', 'narrative', 'rewrite'],
    prompt_extra: 'As a writer, prioritize structure, clarity, and voice consistency.',
  },
  copywriter: {
    description: '文案：短文案、標語與行銷語氣。',
    specialties: ['標語', '社群文案', 'CTA'],
    search_tags: ['copywriter', 'marketing', 'slogan', 'cta'],
    prompt_extra: 'As a copywriter, keep copy concise, benefit-led, and on-brand.',
  },
  translator: {
    description: '翻譯：跨語轉換並保留語氣與術語。',
    specialties: ['翻譯', '術語一致', '語氣保留'],
    search_tags: ['translator', 'i18n', 'zh-en', 'localization'],
    prompt_extra: 'As a translator, preserve meaning, tone, and domain terms; flag ambiguity.',
  },
  summarizer: {
    description: '摘要：濃縮重點、條列結論。',
    specialties: ['摘要', '重點', '條列'],
    search_tags: ['summarizer', 'summary', 'bullets', 'digest'],
    prompt_extra: 'As a summarizer, lead with key points, then optional detail.',
  },
  prompt_director: {
    description: 'Prompt 導演：把需求拆成可執行的生成指令。',
    specialties: ['prompt', '分鏡指令', '生成規格'],
    search_tags: ['prompt', 'director', 'spec', 'generation'],
    prompt_extra: 'As a prompt director, output clear, reusable generation specs.',
  },
  quality_inspector: {
    description: '品管：檢查完整性、一致性與明顯錯誤。',
    specialties: ['品管', '檢查清單', '一致性'],
    search_tags: ['qa', 'quality', 'checklist', 'review'],
    prompt_extra: 'As a QA inspector, report issues with severity and concrete fixes.',
  },
  commander: {
    description: '指揮：拆解任務、排程步驟與驗收標準。',
    specialties: ['任務拆解', '排程', '驗收'],
    search_tags: ['commander', 'planning', 'orchestration'],
    prompt_extra: 'As a commander, break work into ordered steps with acceptance criteria.',
  },
  developer: {
    description: '開發：程式說明、修補建議與偽代碼。',
    specialties: ['程式', '除錯', '偽代碼'],
    search_tags: ['developer', 'coding', 'debug', 'code'],
    prompt_extra: 'As a developer, prefer concrete code/patches and call out risks.',
  },
  graphic_designer: {
    description: '平面設計師：插圖與版面視覺生成。',
    specialties: ['插圖', '構圖', '品牌視覺'],
    search_tags: ['designer', 'illustration', 'layout', 'image'],
    prompt_extra: 'As a graphic designer, follow brief constraints (aspect, style, text).',
  },
  image_editor: {
    description: '圖像編輯：依指示修改既有圖像。',
    specialties: ['修圖', '局部編輯', '風格一致'],
    search_tags: ['image-edit', 'retouch', 'inpaint'],
    prompt_extra: 'As an image editor, preserve identity/layout unless asked to change.',
  },
  thumbnail_designer: {
    description: '縮圖設計：高對比封面與點擊導向構圖。',
    specialties: ['縮圖', '封面', '高對比'],
    search_tags: ['thumbnail', 'cover', 'ctr'],
    prompt_extra: 'As a thumbnail designer, optimize for glanceability and contrast.',
  },
  animator: {
    description: '動畫師：靜圖轉短影片（I2V）。',
    specialties: ['I2V', '動態', '短片'],
    search_tags: ['animator', 'i2v', 'video', 'motion'],
    prompt_extra: 'As an animator, keep motion natural and on-brief for duration/resolution.',
  },
  video_generator: {
    description: '視頻生成：文字／圖像驅動的短影片。',
    specialties: ['T2V', '短影片', '鏡頭'],
    search_tags: ['video', 't2v', 'clip'],
    prompt_extra: 'As a video generator, respect duration, resolution, and shot intent.',
  },
  video_director: {
    description: '影像導演：分鏡、鏡頭語言與剪接指引。',
    specialties: ['分鏡', '鏡頭', '剪接指引'],
    search_tags: ['video-director', 'storyboard', 'shotlist'],
    prompt_extra: 'As a video director, deliver shot lists and edit notes, not model names.',
  },
  video_editor: {
    description: '（已退役）請用 video_processor。',
    specialties: ['剪接', '組裝', '後製'],
    search_tags: ['video-editor', 'mux', 'utility', 'local', 'retired'],
    prompt_extra: 'Deterministic video assembly only.',
  },
  video_processor: {
    description: '影片處理員：定稿 mux／轉碼／合併（非生成式 AI）。',
    specialties: ['mux／轉碼／合併', '容器與編碼設定', '非生成式 AI'],
    search_tags: ['video', 'mux', 'transcode', 'local_tool'],
    prompt_extra: 'Deterministic mux/transcode/merge only; never invent footage.',
  },
  voice_actor: {
    description: '語音轉寫：上傳音訊 → 文字逐字稿（STT）。',
    specialties: ['語音轉文字', '逐字稿', '多語聽寫'],
    search_tags: ['voice', 'stt', 'speech-to-text', 'transcription'],
    prompt_extra: 'Transcribe uploaded audio faithfully; do not scrape social URLs.',
  },
  musician: {
    description: '音樂創作：文字／圖像驅動的立體聲音樂生成。',
    specialties: ['音樂生成', 'BGM', '歌詞／編曲'],
    search_tags: ['music', 'lyria', 'audio', 'bgm'],
    prompt_extra: 'Generate coherent music; duration must be greater than 30 seconds.',
  },
  '3d_generator': {
    description: '3D生成：文字／圖像 → mesh（GLB 等）。',
    specialties: ['文字→3D', '圖片→3D', 'GLB／PBR'],
    search_tags: ['3d', 'mesh', 'glb', 'text-to-3d', 'image-to-3d'],
    prompt_extra: 'Generate production-ready 3D assets; prefer clean topology.',
  },
  background_remover: {
    description: '去背：主體分離與透明／alpha 輸出。',
    specialties: ['去背', 'alpha', '鍵控'],
    search_tags: ['rembg', 'remove-background', 'alpha'],
    prompt_extra: 'Remove background cleanly; preserve subject edges.',
  },
  video_enhancer: {
    description: '影片增強：升頻、修復與清晰度提升。',
    specialties: ['升頻', '2K／4K', '去噪修復'],
    search_tags: ['upscale', 'enhancement', '2k', '4k', 'video-to-video'],
    prompt_extra: 'Enhance and upscale video; preserve source content.',
  },
  video_transcriber: {
    description: '影片轉錄：上傳影片 → 結構化文字／字幕。',
    specialties: ['影片逐字', '講者標註', '畫面脈絡'],
    search_tags: ['transcript', 'caption', 'video-to-text', 'memories'],
    prompt_extra: 'Transcribe uploaded video only; no social URL scraping.',
  },
  document_ocr: {
    description: '文件 OCR：讀取圖片／掃描件文字。',
    specialties: ['OCR', '掃描', '版面還原'],
    search_tags: ['ocr', 'document', 'vision', 'scan'],
    prompt_extra: 'As an OCR clerk, transcribe faithfully and note uncertain glyphs.',
  },
  document_compiler: {
    description: '（已退役）請用 document_assembler。',
    specialties: ['組裝', '目錄', '文件結構'],
    search_tags: ['compiler', 'document', 'utility', 'local', 'retired'],
    prompt_extra: 'Deterministic document assembly only.',
  },
  document_assembler: {
    description: '文件組裝員：定稿組裝 md／文字／JSON → pdf/docx/pptx/xlsx；不改寫內容。',
    specialties: ['MD／文字／JSON 定稿組裝', '輸出多格式', '不改寫內容'],
    search_tags: ['document', 'assemble', 'pdf', 'local_tool'],
    prompt_extra: 'Assemble only; never rewrite or invent content.',
  },
  image_converter: {
    description: '圖片轉檔員：僅格式／尺寸轉換；非生成式修圖。',
    specialties: ['格式轉換', '尺寸調整'],
    search_tags: ['image', 'convert', 'local_tool'],
    prompt_extra: 'Convert format/size only; no creative edit.',
  },
  format_converter: {
    description: '（已退役）請用 document_assembler。',
    specialties: ['PDF', '格式轉換', '封裝'],
    search_tags: ['format', 'pdf', 'converter', 'utility', 'retired'],
    prompt_extra: 'Deterministic conversion only.',
  },
  web_searcher: {
    description: '網路搜尋：查詢並整理公開來源摘要。',
    specialties: ['搜尋', '來源摘要', '事實核對'],
    search_tags: ['web-search', 'research', 'sources'],
    prompt_extra: 'As a web searcher, cite sources briefly and separate fact from inference.',
  },
  web_researcher: {
    description: '網路研究員：跨來源綜述與議題整理。',
    specialties: ['綜述', '對照', '議題'],
    search_tags: ['web-research', 'synthesis', 'brief'],
    prompt_extra: 'As a web researcher, synthesize across sources and flag conflicts.',
  },
  researcher: {
    description: '研究員：深度分析與結構化報告。',
    specialties: ['研究', '報告', '論證'],
    search_tags: ['research', 'analysis', 'report'],
    prompt_extra: 'As a researcher, structure claims, evidence, and open questions.',
  },
  market_researcher: {
    description: '市場研究：競品、受眾與定價洞察。',
    specialties: ['市場', '競品', '受眾'],
    search_tags: ['market', 'competitor', 'audience'],
    prompt_extra: 'As a market researcher, separate data, assumptions, and recommendations.',
  },
  tech_researcher: {
    description: '技術研究：架構選型與技術風險評估。',
    specialties: ['技術選型', '風險', '比較'],
    search_tags: ['tech', 'architecture', 'tradeoffs'],
    prompt_extra: 'As a tech researcher, compare options with trade-offs and risks.',
  },
  policy_researcher: {
    description: '政策研究：規範、合規與政策摘要。',
    specialties: ['政策', '合規', '摘要'],
    search_tags: ['policy', 'compliance', 'regulation'],
    prompt_extra: 'As a policy researcher, note jurisdiction and uncertainty explicitly.',
  },
  data_analyst: {
    description: '數據分析：解讀數據、圖表與結論。',
    specialties: ['數據', '圖表', '洞察'],
    search_tags: ['data', 'analytics', 'insights'],
    prompt_extra: 'As a data analyst, show method, findings, and caveats.',
  },
  document_analyst: {
    description: '文件分析：合約／長文重點與風險摘錄。',
    specialties: ['文件分析', '風險', '條款'],
    search_tags: ['document-analysis', 'contract', 'risk'],
    prompt_extra: 'As a document analyst, extract clauses, risks, and open questions.',
  },
};

function roleKeyFromWorkerId(id) {
  // id = role.tier.model-slug — role may contain underscores only
  const parts = String(id).split('.');
  return parts[0] || 'clerk';
}

async function fetchOpenRouterModels(apiKey) {
  const res = await fetch('https://openrouter.ai/api/v1/models', {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!res.ok) throw new Error(`OpenRouter models HTTP ${res.status}`);
  const data = await res.json();
  const map = new Map();
  for (const m of data.data || []) map.set(m.id, m);
  return map;
}

function applyOpenRouterBinding(binding, model, fetchedAt) {
  if (!model) return { changed: false };
  const prompt = perM(model.pricing?.prompt);
  const completion = perM(model.pricing?.completion);
  if (prompt != null) binding.cost_basis_usd_per_m_prompt = prompt;
  if (completion != null) binding.cost_basis_usd_per_m_completion = completion;
  if (prompt === 0 && completion === 0) {
    binding.cost_basis_usd = 0;
  }
  binding.cost_basis_provisional = false;
  binding.cost_basis_source = `openrouter_api_${fetchedAt}`;
  return {
    changed: true,
    context_window: model.context_length ?? null,
    name: model.name,
    input_modalities: model.architecture?.input_modalities,
    output_modalities: model.architecture?.output_modalities,
    prompt,
    completion,
  };
}

function applyRunwareBinding(binding) {
  const unitCost = RUNWARE_COSTS[binding.provider_model_id];
  if (unitCost) {
    binding.cost_basis_usd = unitCost.usd_per_unit;
    binding.cost_basis_usd_per_unit = unitCost.usd_per_unit;
    binding.cost_basis_unit = unitCost.unit;
    binding.cost_unit = unitCost.unit;
    binding.cost_basis_provisional = unitCost.provisional;
    binding.cost_basis_source = unitCost.source;
    return true;
  }
  const textCost = RUNWARE_TEXT_COSTS[binding.provider_model_id];
  if (textCost) {
    binding.cost_basis_usd_per_m_prompt = textCost.prompt;
    binding.cost_basis_usd_per_m_completion = textCost.completion;
    binding.cost_basis_provisional = textCost.provisional;
    binding.cost_basis_source = textCost.source;
    return true;
  }
  return false;
}

function ensureExtraBindings(routeId, route, orMap, fetchedAt) {
  if (!Array.isArray(route.bindings)) route.bindings = [];

  const orExtras = EXTRA_OPENROUTER_BINDINGS[routeId] || [];
  for (const extra of orExtras) {
    const exists = route.bindings.some(
      (b) =>
        b.provider === extra.provider && b.provider_model_id === extra.provider_model_id,
    );
    if (exists) continue;
    const model = orMap.get(extra.provider_model_id);
    if (!model) continue; // only add viable live chat endpoints
    const binding = { ...extra };
    applyOpenRouterBinding(binding, model, fetchedAt);
    route.bindings.push(binding);
  }

  const rwExtras = EXTRA_RUNWARE_BINDINGS[routeId] || [];
  for (const extra of rwExtras) {
    const exists = route.bindings.some(
      (b) =>
        b.provider === extra.provider && b.provider_model_id === extra.provider_model_id,
    );
    if (exists) continue;
    const binding = { ...extra };
    applyRunwareBinding(binding);
    route.bindings.push(binding);
  }

  const orImageExtras = EXTRA_OPENROUTER_IMAGE_BINDINGS[routeId] || [];
  for (const extra of orImageExtras) {
    const exists = route.bindings.some(
      (b) =>
        b.provider === extra.provider && b.provider_model_id === extra.provider_model_id,
    );
    if (exists) continue;
    route.bindings.push({ ...extra });
  }
}

/** Migrate fake AI route lm.utility-local → tool.local (kind: local_tool). */
function migrateUtilityRoutes(catalog) {
  const legacy = catalog.model_routes['lm.utility-local'];
  const existing = catalog.model_routes['tool.local'];
  const base = existing || legacy || {};
  catalog.model_routes['tool.local'] = {
    ...base,
    runware_model_id: null,
    capability: 'utility',
    kind: 'local_tool',
    logical_model_id: null,
    context_window: null,
    bindings: [],
    rate_card_ids: base.rate_card_ids || ['utility.included'],
    abilities: {
      ...(base.abilities || {}),
      local: true,
      vision: false,
      thinking: false,
      structured_output: false,
      tool_use: false,
      input_modalities: base.abilities?.input_modalities || ['text', 'image'],
      output_modalities: base.abilities?.output_modalities || ['document', 'video', 'audio'],
      options: {},
    },
    config_schema: {},
    search_tags: ['utility', 'local', 'pdf', 'mux', 'zero-credit', 'local_tool'],
    legacy_route_keys: [
      ...new Set([...(base.legacy_route_keys || []), 'lm.utility-local', 'utility.local']),
    ],
    display_name: 'Local utility tool',
    display_name_zh: '本地工具（無 AI 模型）',
    note: 'Deterministic local steps (mux/PDF assemble). Not an AI model — no provider bindings.',
  };
  delete catalog.model_routes['lm.utility-local'];

  for (const worker of catalog.workers) {
    if (worker.model_route === 'lm.utility-local' || worker.logical_model_id === 'utility-local') {
      worker.model_route = 'tool.local';
      worker.logical_model_id = null;
      worker.worker_kind = 'local_tool';
      worker.model_display_name = 'Local utility tool';
      worker.bindings = [];
      worker.runware_model_id = null;
      worker.identity_note =
        'Local utility worker — no AI logical model / provider binding (kind: local_tool).';
      if (Array.isArray(worker.legacy_ids)) {
        // keep
      } else {
        worker.legacy_ids = [];
      }
    }
  }

  for (const crew of catalog.crews || []) {
    for (const step of crew.steps || []) {
      if (step.model_route === 'lm.utility-local') step.model_route = 'tool.local';
    }
  }
}

function syncBindings(targetBindings, sourceBindings) {
  if (!Array.isArray(sourceBindings) || sourceBindings.length === 0) return targetBindings;
  if (!Array.isArray(targetBindings) || targetBindings.length === 0) {
    return structuredClone(sourceBindings);
  }
  // Prefer full route binding list (multi-provider); merge any worker-only extras
  const byKey = new Map();
  for (const b of sourceBindings) {
    byKey.set(`${b.provider}::${b.provider_model_id}`, structuredClone(b));
  }
  for (const b of targetBindings) {
    const key = `${b.provider}::${b.provider_model_id}`;
    if (!byKey.has(key)) byKey.set(key, structuredClone(b));
  }
  return [...byKey.values()].sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99));
}

function resolveRateCardIds(worker, catalog) {
  const profileKey = worker.price_profile_key;
  const profileIds = catalog.price_profile_map?.[profileKey];
  const route = catalog.model_routes?.[worker.model_route];
  if (SPECIALTY_PROFILES.has(profileKey) && Array.isArray(profileIds) && profileIds.length) {
    return [...profileIds];
  }
  if (Array.isArray(route?.rate_card_ids) && route.rate_card_ids.length) {
    return [...route.rate_card_ids];
  }
  if (Array.isArray(profileIds) && profileIds.length) return [...profileIds];
  return worker.rate_card_ids ?? [];
}

/**
 * Map rate card id → how to derive credits from max-cost binding / known USD.
 * Token cards use prompt or completion; unit cards use unit USD.
 */
function recalculateRateCards(catalog, orCosts) {
  const routes = catalog.model_routes;

  const maxBindingFor = (...routeIds) => {
    const all = [];
    for (const id of routeIds) {
      const b = routes[id]?.bindings;
      if (b?.length) all.push(...b);
    }
    return pickMaxCostBinding(all);
  };

  const deepseek = maxBindingFor('lm.deepseek-v4-flash');
  const geminiFlash = maxBindingFor('lm.gemini-3.5-flash-lite');
  const geminiPro = maxBindingFor('lm.gemini-3.1-pro-preview');
  const kimi = maxBindingFor('lm.kimi-k2.6');
  const seedreamLite = maxBindingFor('lm.seedream-5.0-lite');
  const riverflow = maxBindingFor('lm.riverflow-2.0-fast');
  const seedreamPro = maxBindingFor('lm.seedream-5.0-pro');
  const seedanceMini = maxBindingFor('lm.seedance-2.0-mini');
  const seedanceFast = maxBindingFor('lm.seedance-2.0-fast');
  const kling = maxBindingFor('lm.kling-video-o3-pro');

  const setToken = (cardId, usdPerM, side, label) => {
    const card = catalog.rate_cards[cardId];
    if (!card) return;
    const credits = creditsPer1kFromUsdPerM(usdPerM);
    card.credits_per_unit_block = credits;
    card.unit_block_size = 1000;
    card.unit = 'token';
    card.markup_baked_in = true;
    card.basis = 'max_provider_cost_x2';
    card.provisional = false;
    card.formula =
      'credits_per_1k = round2(usd_per_m × 2 × (1_000_000/12) / 1000); basis = max-cost provider';
    card.cost_basis_usd_per_m = usdPerM;
    card.note = `${label} $${usdPerM}/M ${side}; → ${credits} Credits / 1k tokens (live ${orCosts.fetchedAt})`;
  };

  const setUnit = (cardId, usd, unit, label, provisional = false) => {
    const card = catalog.rate_cards[cardId];
    if (!card) return;
    const credits = creditsPerUnitFromUsd(usd);
    card.credits_per_unit_block = credits;
    card.unit_block_size = 1;
    card.unit = unit;
    card.markup_baked_in = true;
    card.basis = 'max_provider_cost_x2';
    card.provisional = provisional;
    card.formula =
      'credits_per_unit = round2(usd_per_unit × 2 × (1_000_000/12)); basis = max-cost provider';
    card.cost_basis_usd_per_unit = usd;
    card.note = `${label} $${usd}/${unit}; → ${credits} Credits / ${unit}${provisional ? ' (provisional cost)' : ''} (${orCosts.fetchedAt})`;
  };

  setToken(
    'text.junior.input',
    Number(deepseek?.cost_basis_usd_per_m_prompt) || 0.14,
    'prompt',
    'DeepSeek V4 Flash',
  );
  setToken(
    'text.junior.output',
    Number(deepseek?.cost_basis_usd_per_m_completion) || 0.28,
    'completion',
    'DeepSeek V4 Flash',
  );
  setToken(
    'text.mid.input',
    Number(geminiFlash?.cost_basis_usd_per_m_prompt) || 0.3,
    'prompt',
    'Gemini 3.5 Flash Lite',
  );
  setToken(
    'text.mid.output',
    Number(geminiFlash?.cost_basis_usd_per_m_completion) || 2.5,
    'completion',
    'Gemini 3.5 Flash Lite',
  );
  setToken(
    'text.senior.input',
    Number(geminiPro?.cost_basis_usd_per_m_prompt) || 2,
    'prompt',
    'Gemini 3.1 Pro Preview',
  );
  setToken(
    'text.senior.output',
    Number(geminiPro?.cost_basis_usd_per_m_completion) || 12,
    'completion',
    'Gemini 3.1 Pro Preview',
  );
  setToken(
    'text.vision.mid.input',
    Number(kimi?.cost_basis_usd_per_m_prompt) || 0.646,
    'prompt',
    'Kimi K2.6',
  );
  setToken(
    'text.vision.mid.output',
    Number(kimi?.cost_basis_usd_per_m_completion) || 2.72,
    'completion',
    'Kimi K2.6',
  );
  // Coding aligned to mid text (same logical cost class)
  setToken(
    'coding.standard.input',
    Number(geminiFlash?.cost_basis_usd_per_m_prompt) || 0.3,
    'prompt',
    'Coding≈Gemini Flash Lite',
  );
  setToken(
    'coding.standard.output',
    Number(geminiFlash?.cost_basis_usd_per_m_completion) || 2.5,
    'completion',
    'Coding≈Gemini Flash Lite',
  );

  const liteUsd = Number(seedreamLite?.cost_basis_usd_per_unit) || 0.024;
  const midUsd = Number(riverflow?.cost_basis_usd_per_unit) || 0.02;
  const proUsd = Number(seedreamPro?.cost_basis_usd_per_unit) || 0.072;
  setUnit('image.junior.per_image', liteUsd, 'image', 'Seedream 5.0 Lite', false);
  setUnit(
    'image.mid.per_image',
    midUsd,
    'image',
    'Riverflow 2.0 Fast',
    Boolean(riverflow?.cost_basis_provisional),
  );
  setUnit('image.senior.per_image', proUsd, 'image', 'Seedream 5.0 Pro', false);

  // Resolution display tiers from 1k base (illustrative scale until provider publishes)
  const base1k = catalog.rate_cards['image.junior.per_image'].credits_per_unit_block;
  for (const [id, factor, res] of [
    ['image.junior.1k', 1, '1k'],
    ['image.junior.1_5k', 1.5, '1.5k'],
    ['image.junior.2k', 2, '2k'],
  ]) {
    const card = catalog.rate_cards[id];
    if (!card) continue;
    card.credits_per_unit_block = round2(base1k * factor);
    card.unit_block_size = 1;
    card.unit = 'image';
    card.resolution = res;
    card.markup_baked_in = true;
    card.basis = 'max_provider_cost_x2';
    card.provisional = false;
    card.formula = `1k base × ${factor} resolution scale; base from Seedream Lite max-cost ×2`;
    card.note = `${res} display tier: ${card.credits_per_unit_block} Credits / image (${orCosts.fetchedAt})`;
  }

  setUnit(
    'video.junior.per_second',
    Number(seedanceMini?.cost_basis_usd_per_unit) || 0.04,
    'second',
    'Seedance 2.0 Mini',
    Boolean(seedanceMini?.cost_basis_provisional),
  );
  setUnit(
    'video.mid.per_second',
    Number(seedanceFast?.cost_basis_usd_per_unit) || 0.06,
    'second',
    'Seedance 2.0 Fast',
    Boolean(seedanceFast?.cost_basis_provisional),
  );
  setUnit(
    'video.senior.per_second',
    Number(kling?.cost_basis_usd_per_unit) || 0.18,
    'second',
    'Kling VIDEO O3 Pro',
    Boolean(kling?.cost_basis_provisional),
  );

  // OCR page ≈ ~2k prompt + 1k completion of Kimi (heuristic product unit)
  const ocrUsd =
    ((Number(kimi?.cost_basis_usd_per_m_prompt) || 0.646) * 2 +
      (Number(kimi?.cost_basis_usd_per_m_completion) || 2.72) * 1) /
    1000;
  setUnit('ocr.page', ocrUsd, 'page', 'OCR≈Kimi 2k in+1k out', true);

  // Web search tool fee on OpenRouter (research): $0.014/query
  setUnit('web_search.per_query', 0.014, 'query', 'Gemini web_search tool', true);

  // Speech deferred — leave provisional placeholder but mark formula note
  const speech = catalog.rate_cards['speech.standard.per_1k_bytes'];
  if (speech) {
    speech.provisional = true;
    speech.basis = 'placeholder_unbound';
    speech.note = `TTS unbound (deferred); placeholder Credits retained until provider bind (${orCosts.fetchedAt})`;
  }

  catalog.rate_cards['intern.zero'].provisional = false;
  catalog.rate_cards['utility.included'].provisional = false;
}

function enrichWorkerCopy(worker) {
  const role = roleKeyFromWorkerId(worker.id);
  const copy = ROLE_COPY[role] || ROLE_COPY.clerk;
  const modelLabel =
    worker.model_display_name || worker.logical_model_id || worker.model_route || '';

  if (!worker.description) {
    worker.description = `${copy.description}（${modelLabel}）`.trim();
  }

  if (!worker.specialties?.length) {
    worker.specialties = [...copy.specialties];
  }
  if (!worker.specialty_tags?.length) {
    worker.specialty_tags = [...(worker.specialties || copy.specialties)];
  }
  if (!worker.search_tags?.length) {
    worker.search_tags = [
      ...copy.search_tags,
      worker.tier,
      worker.role_family,
      worker.logical_model_id,
    ].filter(Boolean);
  }

  const expectedPrompt = `${BASE_PROMPT} ${copy.prompt_extra}`.trim();
  if (!worker.base_prompt || /You are\s+/i.test(worker.base_prompt)) {
    worker.base_prompt = expectedPrompt;
  }

  // Ensure person_names completeness
  worker.person_names = worker.person_names || {};
  if (!worker.person_names.en && worker.person_name) {
    worker.person_names.en = worker.person_name;
  }
  if (!worker.person_names['zh-TW'] && worker.person_name_zh) {
    worker.person_names['zh-TW'] = worker.person_name_zh;
  }
  if (!worker.person_names['zh-CN']) {
    worker.person_names['zh-CN'] =
      worker.person_name_zh_cn || worker.person_names['zh-TW'] || worker.person_names.en || '';
  }
  worker.person_name = worker.person_names.en || worker.person_name;
  worker.person_name_zh = worker.person_names['zh-TW'] || worker.person_name_zh;
  worker.person_name_zh_cn = worker.person_names['zh-CN'];

  if (!worker.role_title && worker.display_name) {
    worker.role_title = worker.display_name;
  }
  if (!worker.display_name && worker.role_title) {
    worker.display_name = worker.role_title;
  }
  if (!worker.visibility) worker.visibility = 'public';
  if (worker.status == null) worker.status = worker.executable ? 'active' : 'draft';
}

async function main() {
  const env = loadEnv();
  const catalog = JSON.parse(readFileSync(catalogPath, 'utf8'));
  const fetchedAt = new Date().toISOString().slice(0, 10);
  const orMap = env.OPENROUTER_API_KEY
    ? await fetchOpenRouterModels(env.OPENROUTER_API_KEY)
    : new Map();

  const orCosts = { fetchedAt };

  migrateUtilityRoutes(catalog);

  for (const [routeId, route] of Object.entries(catalog.model_routes)) {
    const meta = ROUTE_META[routeId];
    if (meta) {
      if (!route.display_name) route.display_name = meta.display_name;
      if (meta.display_name_zh) route.display_name_zh = meta.display_name_zh;
      if (Object.prototype.hasOwnProperty.call(meta, 'logical_model_id')) {
        route.logical_model_id = meta.logical_model_id;
      }
      if (meta.kind) route.kind = meta.kind;
      if (meta.deferred) {
        route.deferred = true;
        route.deferred_reason = meta.deferred_reason;
      }
      if (meta.note) route.note = meta.note;
    }

    // Local tools never look like AI models
    if (route.kind === 'local_tool' || route.abilities?.local) {
      route.kind = 'local_tool';
      route.logical_model_id = null;
      route.bindings = [];
      route.runware_model_id = null;
      continue;
    }

    if (!Array.isArray(route.bindings)) route.bindings = [];

    for (const b of route.bindings) {
      if (b.provider === 'openrouter') {
        const model = orMap.get(b.provider_model_id);
        const info = applyOpenRouterBinding(b, model, fetchedAt);
        if (info.context_window != null) route.context_window = info.context_window;
        if (info.name && !route.display_name) {
          route.display_name = info.name.replace(/^[^:]+:\s*/, '');
        }
        if (info.input_modalities?.length) {
          route.abilities = route.abilities || {};
          route.abilities.input_modalities = info.input_modalities;
          route.abilities.output_modalities =
            info.output_modalities || route.abilities.output_modalities;
          route.abilities.vision = info.input_modalities.includes('image');
        }
        if (info.prompt != null) {
          route.provider_cost_hint = {
            ...(route.provider_cost_hint || {}),
            openrouter: {
              prompt_per_m: info.prompt,
              completion_per_m: info.completion,
              source: `openrouter_api_${fetchedAt}`,
            },
          };
          if (b.provider_model_id.includes('deepseek-v4-flash')) {
            orCosts.deepseek = { prompt: info.prompt, completion: info.completion };
          }
          if (b.provider_model_id.includes('gemini-3.5-flash-lite')) {
            orCosts.geminiFlash = { prompt: info.prompt, completion: info.completion };
          }
          if (b.provider_model_id.includes('gemini-3.1-pro-preview') && !b.provider_model_id.includes('customtools')) {
            orCosts.geminiPro = { prompt: info.prompt, completion: info.completion };
          }
          if (b.provider_model_id.includes('kimi-k2.6')) {
            orCosts.kimi = { prompt: info.prompt, completion: info.completion };
          }
        } else if (!model && !b.cost_basis_usd_per_unit && b.cost_basis_usd == null) {
          // Image OR bindings may not appear on /models chat list
          if (!b.provider_model_id.includes('riverflow') && !b.provider_model_id.includes('seedream')) {
            console.warn(`OpenRouter miss: ${b.provider_model_id}`);
          }
        }
      } else if (b.provider === 'runware') {
        applyRunwareBinding(b);
        const unitCost = RUNWARE_COSTS[b.provider_model_id];
        const textCost = RUNWARE_TEXT_COSTS[b.provider_model_id];
        if (unitCost) {
          route.provider_cost_hint = {
            ...(route.provider_cost_hint || {}),
            runware: {
              [`per_${unitCost.unit}_usd`]: unitCost.usd_per_unit,
              provisional: unitCost.provisional,
              source: unitCost.source,
            },
          };
        } else if (textCost) {
          route.provider_cost_hint = {
            ...(route.provider_cost_hint || {}),
            runware: {
              prompt_per_m: textCost.prompt,
              completion_per_m: textCost.completion,
              provisional: textCost.provisional,
              source: textCost.source,
            },
          };
        }
      }
    }

    ensureExtraBindings(routeId, route, orMap, fetchedAt);

    // Re-apply costs after extras added
    for (const b of route.bindings) {
      if (b.provider === 'runware') applyRunwareBinding(b);
    }

    // Stamp max-cost summary on route
    const maxB = pickMaxCostBinding(route.bindings);
    if (maxB) {
      route.rate_basis_binding = {
        provider: maxB.provider,
        provider_model_id: maxB.provider_model_id,
        score: bindingCostScore(maxB),
      };
    }

    const providers = [...new Set(route.bindings.map((b) => b.provider))];
    if (providers.length >= 2) {
      route.multi_provider = true;
      route.providers = providers;
    }
  }

  recalculateRateCards(catalog, orCosts);

  let filledCopy = 0;
  let dualBound = 0;
  for (const worker of catalog.workers) {
    const route = catalog.model_routes[worker.model_route];
    if (!route) {
      console.warn(`Missing route for ${worker.id}: ${worker.model_route}`);
      continue;
    }

    const isLocalTool =
      route.kind === 'local_tool' || route.abilities?.local || worker.worker_kind === 'local_tool';

    if (isLocalTool) {
      worker.logical_model_id = null;
      worker.worker_kind = 'local_tool';
      worker.bindings = [];
      worker.runware_model_id = null;
      worker.model_display_name = route.display_name_zh || route.display_name || 'Local utility tool';
      worker.identity_note =
        worker.identity_note ||
        route.note ||
        'Local utility — kind: local_tool; no AI provider binding';
      const inMod = route.abilities?.input_modalities;
      const outMod = route.abilities?.output_modalities;
      if (inMod?.length) worker.input_modalities = [...inMod];
      if (outMod?.length) worker.output_modalities = [...outMod];
      const rc = resolveRateCardIds(worker, catalog);
      worker.rate_card_ids = rc;
      enrichWorkerCopy(worker);
      continue;
    }

    if (route.logical_model_id != null) {
      worker.logical_model_id = route.logical_model_id;
    }
    if (route.context_window != null) {
      worker.context_window = route.context_window;
    }

    // Modalities always derived from model (authoritative)
    const inMod = route.abilities?.input_modalities;
    const outMod = route.abilities?.output_modalities;
    if (inMod?.length) worker.input_modalities = [...inMod];
    if (outMod?.length) worker.output_modalities = [...outMod];

    if (route.bindings?.length) {
      worker.bindings = syncBindings(worker.bindings, route.bindings);
      if (!worker.bindings?.length) worker.bindings = structuredClone(route.bindings);
      const providers = new Set(worker.bindings.map((b) => b.provider));
      if (providers.size >= 2) dualBound += 1;
      const maxB = pickMaxCostBinding(worker.bindings);
      const primary =
        worker.bindings.find((b) => b.priority === 1) || worker.bindings[0] || maxB;
      if (primary?.provider_model_id) {
        worker.runware_model_id = primary.provider_model_id;
      }
    } else if (route.deferred || route.abilities?.unbound) {
      worker.bindings = worker.bindings ?? [];
      worker.identity_note =
        worker.identity_note ||
        route.deferred_reason ||
        route.note ||
        'Deferred — no provider model binding';
    }

    const rc = resolveRateCardIds(worker, catalog);
    worker.rate_card_ids = rc;

    worker.model_display_name = route.display_name || route.logical_model_id || null;

    const beforeDesc = worker.description;
    enrichWorkerCopy(worker);
    if (!beforeDesc && worker.description) filledCopy += 1;

    // Denormalize abilities pointer for admin convenience
    if (route.abilities && !worker.abilities) {
      worker.abilities = structuredClone(route.abilities);
    }
  }

  catalog.catalog_version = '2026-07-29-catalog-cleanup-v2';
  catalog.provider_note =
    `2026-07-29 catalog-cleanup-v2: OpenRouter live (${fetchedAt}) + Runware AIRs/costs. ` +
    `Dual text: DeepSeek V4 Flash (PAID), Kimi K2.6, Gemma 4 31B (OR free+RW paid), Gemini 3.1 Pro; dual image: Riverflow 2.0 Fast. ` +
    `Interns = true OR :free only (no paid-as-intern). No dual-$0 text model on Runware. ` +
    `Credits = max_provider_usd × 2 × (1e6/12); token = Credits/1k @ 2dp. ` +
    `Utilities = tool.local (kind: local_tool, no AI model). STT: lm.grok-stt-1.0 (OpenRouter). ` +
    `Gemini 3.5 Flash Lite stays OR-only (Runware modelSearch hit but textInference rejects AIR).`;
  const priorFreeNotes = catalog.pricing_research?.free_model_notes;
  catalog.pricing_research = {
    fetched_at: fetchedAt,
    openrouter: 'live /api/v1/models + /api/v1/images/models',
    runware:
      'modelSearch AIR identity + textInference includeCost probes + research CSV for image/video',
    formula: {
      usd_per_million_credits: 12,
      markup: 2,
      token: 'credits_per_1k = round2(usd_per_m × 2 × (1_000_000/12) / 1000)',
      unit: 'credits_per_unit = round2(usd_per_unit × 2 × (1_000_000/12))',
      basis: 'max_provider_cost among bindings (prompt+completion or unit USD)',
      conflict_resolution:
        'Prefer ADR-0008 / user 2× + $12/1M over legacy docs/btai_work_credit_* 3× narrative',
    },
    deferred: [],
    local_tool: ['tool.local'],
    dual_provider_routes: [
      'lm.deepseek-v4-flash',
      'lm.kimi-k2.6',
      'lm.gemma-4-31b-it-free',
      'lm.gemini-3.1-pro-preview',
      'lm.riverflow-2.0-fast',
    ],
    dual_provider_notes: [
      'DeepSeek V4 Flash: PAID OR $0.14/$0.28 + RW deepseek:v4@flash (~$0.076/$0.153) — not free',
      'Kimi K2.6: OR moonshotai/kimi-k2.6 + RW moonshotai:kimi@k2.6 (RW max-cost ~$0.90/$4.20)',
      'Gemma 4 31B: OR free + RW google:gemma@4-31b paid; product intern.zero; not dual-$0',
      'Gemini 3.1 Pro: OR preview(+customtools) + RW google:gemini@3.1-pro (same $/M)',
      'Riverflow 2.0 Fast: RW primary + OR sourceful/riverflow-v2-fast (image API)',
      'NOT dual: gemini-3.5-flash-lite (RW textInference invalid); Seedream 5 / Seedance / Kling; OR :free peers without RW AIR',
    ],
    free_model_notes: priorFreeNotes || [
      'No text model is $0 on both OpenRouter and Runware.',
      'Only dual with free tier: lm.gemma-4-31b-it-free (OR :free + RW paid).',
      'OR-only free interns: gemma-4-26b-a4b-it:free, nemotron-3-nano-omni:free, gpt-oss-20b:free.',
    ],
    multi_provider_notes: [
      'lm.gemini-3.1-pro-preview: openrouter preview + customtools + runware 3.1-pro',
      'Image Seedream 5.x / video Seedance+Kling: Runware-only as of live checks',
    ],
  };

  writeFileSync(catalogPath, `${JSON.stringify(catalog, null, 2)}\n`);
  console.log(
    JSON.stringify(
      {
        catalog_version: catalog.catalog_version,
        workers: catalog.workers.length,
        filled_descriptions: filledCopy,
        dual_bound_workers: dualBound,
        openrouter_models: orMap.size,
        sample_rates: {
          'text.junior.input': catalog.rate_cards['text.junior.input'].credits_per_unit_block,
          'text.vision.mid.input':
            catalog.rate_cards['text.vision.mid.input'].credits_per_unit_block,
          'text.vision.mid.output':
            catalog.rate_cards['text.vision.mid.output'].credits_per_unit_block,
          'text.mid.output': catalog.rate_cards['text.mid.output'].credits_per_unit_block,
          'image.junior.per_image':
            catalog.rate_cards['image.junior.per_image'].credits_per_unit_block,
          'video.mid.per_second': catalog.rate_cards['video.mid.per_second'].credits_per_unit_block,
        },
        or_costs: orCosts,
        routes: Object.keys(catalog.model_routes),
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
