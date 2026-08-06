#!/usr/bin/env node
/**
 * Replace catch-all utility-local workers with 3 product-family local_tool workers.
 * Mutates plan/worker-catalog.json in place.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const catalogPath = resolve(root, 'plan/worker-catalog.json');
const catalog = JSON.parse(readFileSync(catalogPath, 'utf8'));

const VERSION = '2026-07-29-local-tool-families-v1';

const OLD_IDS = new Set([
  'format_converter.utility.utility-local',
  'document_compiler.utility.utility-local',
  'video_editor.utility.utility-local',
]);

const NEW_WORKERS = [
  {
    id: 'document_assembler.utility.local',
    tier: 'utility',
    modality: 'utility',
    display_name: '文件組裝員',
    display_name_en: 'Document Assembler',
    output_type: 'document',
    model_route: 'tool.document_assembler',
    runware_model_id: null,
    price_profile_key: 'tool_document_assemble',
    route_tier: 'utility',
    catalog_tier: 'utility',
    executable: true,
    internal_steps: null,
    v0_roster: true,
    person_name: 'Mr Bind',
    person_name_zh: '阿編',
    person_name_zh_cn: '阿编',
    person_names: { en: 'Mr Bind', 'zh-TW': '阿編', 'zh-CN': '阿编' },
    role_title: '文件組裝員',
    role_title_en: 'Document Assembler',
    role_family: 'document_assembler',
    role_family_zh: '文件組裝員',
    specialties: ['MD／文字／JSON 定稿組裝', '輸出 PDF／DOCX／PPTX／XLSX', '不改寫內容'],
    specialty_tags: ['MD／文字／JSON 定稿組裝', '輸出 PDF／DOCX／PPTX／XLSX', '不改寫內容'],
    search_tags: [
      'document',
      'assemble',
      'pdf',
      'docx',
      'pptx',
      'xlsx',
      'local_tool',
      'deterministic',
    ],
    context_window: null,
    rate_unit: 'job',
    official_crews: ['official.structured-pdf-studio'],
    edit_crew_pool: true,
    bindings: [],
    rate_card_ids: ['tool.document_assemble.per_job'],
    base_prompt:
      'Follow the user\'s input language for any status messages. You are a deterministic document assembler — NOT a writer or rewriter. Assemble markdown, plain text, and/or structured JSON plus assets into the configured output_format (pdf|docx|pptx|xlsx). Preserve wording, headings, lists, tables, and image placement exactly as provided. Do not invent, paraphrase, summarize, or "improve" content. Never invent model or provider names.',
    input_modalities: ['text', 'image', 'file'],
    output_modalities: ['document'],
    visibility: 'public',
    sort_order: 8,
    featured: false,
    status: 'active',
    legacy_ids: [
      'format_converter.utility',
      'format_converter.utility.utility-local',
      'document_compiler.utility',
      'document_compiler.utility.utility-local',
    ],
    logical_model_id: null,
    identity_note:
      'Local tool worker (document family) — worker_kind: local_tool; no AI logical model / provider binding.',
    model_display_name: '本地工具 · 文件組裝',
    description:
      '文件組裝員：依設定輸出格式（pdf／docx／pptx／xlsx）定稿組裝 Markdown／文字／結構化 JSON；不改寫內容。（本地工具）',
    abilities: {
      vision: false,
      thinking: false,
      structured_output: false,
      tool_use: false,
      input_modalities: ['text', 'image', 'file'],
      output_modalities: ['document'],
      options: { output_format_default: 'pdf' },
      local: true,
    },
    worker_kind: 'local_tool',
    config_defaults: { output_format: 'pdf' },
  },
  {
    id: 'image_converter.utility.local',
    tier: 'utility',
    modality: 'utility',
    display_name: '圖片轉檔員',
    display_name_en: 'Image Converter',
    output_type: 'image',
    model_route: 'tool.image_converter',
    runware_model_id: null,
    price_profile_key: 'tool_image_convert',
    route_tier: 'utility',
    catalog_tier: 'utility',
    executable: true,
    internal_steps: null,
    v0_roster: true,
    person_name: 'Ms Pixel',
    person_name_zh: '轉檔小姐',
    person_name_zh_cn: '转档小姐',
    person_names: { en: 'Ms Pixel', 'zh-TW': '轉檔小姐', 'zh-CN': '转档小姐' },
    role_title: '圖片轉檔員',
    role_title_en: 'Image Converter',
    role_family: 'image_converter',
    role_family_zh: '圖片轉檔員',
    specialties: ['格式轉換', '尺寸調整', '無生成／無修圖創意'],
    specialty_tags: ['格式轉換', '尺寸調整', '無生成／無修圖創意'],
    search_tags: ['image', 'convert', 'png', 'jpg', 'webp', 'resize', 'local_tool'],
    context_window: null,
    rate_unit: 'job',
    official_crews: [],
    edit_crew_pool: true,
    bindings: [],
    rate_card_ids: ['tool.image_convert.per_job'],
    base_prompt:
      'Follow the user\'s input language for any status messages. You are a deterministic image converter — NOT an image generator or creative editor. Convert format and/or resize only according to config (output_format, optional max width/height). Do not restyle, inpaint, upscale creatively, or invent pixels beyond resampling. Never invent model or provider names.',
    input_modalities: ['image'],
    output_modalities: ['image'],
    visibility: 'public',
    sort_order: 9,
    featured: false,
    status: 'active',
    legacy_ids: [],
    logical_model_id: null,
    identity_note:
      'Local tool worker (image family) — worker_kind: local_tool; no AI logical model / provider binding.',
    model_display_name: '本地工具 · 圖片轉檔',
    description:
      '圖片轉檔員：僅做格式／尺寸轉換（png／jpg／webp…）；非生成式修圖。（本地工具）',
    abilities: {
      vision: false,
      thinking: false,
      structured_output: false,
      tool_use: false,
      input_modalities: ['image'],
      output_modalities: ['image'],
      options: { output_format_default: 'png' },
      local: true,
    },
    worker_kind: 'local_tool',
    config_defaults: { output_format: 'png' },
  },
  {
    id: 'video_processor.utility.local',
    tier: 'utility',
    modality: 'utility',
    display_name: '影片處理員',
    display_name_en: 'Video Processor',
    output_type: 'video',
    model_route: 'tool.video_processor',
    runware_model_id: null,
    price_profile_key: 'tool_video_process',
    route_tier: 'utility',
    catalog_tier: 'utility',
    executable: true,
    internal_steps: null,
    v0_roster: true,
    person_name: 'Ms Edit',
    person_name_zh: '剪接小姐',
    person_name_zh_cn: '剪接小姐',
    person_names: { en: 'Ms Edit', 'zh-TW': '剪接小姐', 'zh-CN': '剪接小姐' },
    role_title: '影片處理員',
    role_title_en: 'Video Processor',
    role_family: 'video_processor',
    role_family_zh: '影片處理員',
    specialties: ['mux／轉碼／合併', '容器與編碼設定', '非生成式 AI'],
    specialty_tags: ['mux／轉碼／合併', '容器與編碼設定', '非生成式 AI'],
    search_tags: ['video', 'mux', 'transcode', 'merge', 'ffmpeg', 'local_tool', 'bgm'],
    context_window: null,
    rate_unit: 'job',
    official_crews: ['official.snow-scene-short', 'official.short-video-mux'],
    edit_crew_pool: true,
    bindings: [],
    rate_card_ids: ['tool.video_process.per_job'],
    base_prompt:
      'Follow the user\'s input language for any status messages. You are a deterministic video processor — NOT a generative video model. Mux, transcode, mute, overlay BGM, or merge clips per config (container/codec). Do not invent footage, regenerate frames, or creatively re-edit. Never invent model or provider names.',
    input_modalities: ['video', 'audio'],
    output_modalities: ['video'],
    visibility: 'public',
    sort_order: 10,
    featured: false,
    status: 'active',
    legacy_ids: ['video_editor.utility', 'video_editor.utility.utility-local'],
    logical_model_id: null,
    identity_note:
      'Local tool worker (video family) — worker_kind: local_tool; no AI logical model / provider binding.',
    model_display_name: '本地工具 · 影片處理',
    description:
      '影片處理員：定稿 mux／轉碼／合併（容器／編碼可設定）；非生成式 AI。（本地工具）',
    abilities: {
      vision: false,
      thinking: false,
      structured_output: false,
      tool_use: false,
      input_modalities: ['video', 'audio'],
      output_modalities: ['video'],
      options: {
        output_container_default: 'mp4',
        video_codec_default: 'h264',
        audio_codec_default: 'aac',
      },
      local: true,
    },
    worker_kind: 'local_tool',
    config_defaults: {
      output_container: 'mp4',
      video_codec: 'h264',
      audio_codec: 'aac',
    },
  },
];

const TOOL_ROUTES = {
  'tool.document_assembler': {
    runware_model_id: null,
    capability: 'utility',
    kind: 'local_tool',
    logical_model_id: null,
    context_window: null,
    bindings: [],
    rate_card_ids: ['tool.document_assemble.per_job'],
    abilities: {
      vision: false,
      thinking: false,
      structured_output: false,
      tool_use: false,
      input_modalities: ['text', 'image', 'file'],
      output_modalities: ['document'],
      options: {},
      local: true,
    },
    config_schema: {
      output_format: {
        type: 'enum',
        values: ['pdf', 'docx', 'pptx', 'xlsx'],
        default: 'pdf',
        user_visible: true,
        admin_editable: true,
        description_zh: '輸出文件格式（定稿組裝，不改寫內容）',
      },
    },
    search_tags: ['document', 'assemble', 'pdf', 'local_tool'],
    legacy_route_keys: ['utility.local', 'tool.local'],
    display_name: 'Local document assembler',
    display_name_zh: '本地工具 · 文件組裝',
    note: 'Deterministic assemble from md/text/JSON. Not an AI model.',
  },
  'tool.image_converter': {
    runware_model_id: null,
    capability: 'utility',
    kind: 'local_tool',
    logical_model_id: null,
    context_window: null,
    bindings: [],
    rate_card_ids: ['tool.image_convert.per_job'],
    abilities: {
      vision: false,
      thinking: false,
      structured_output: false,
      tool_use: false,
      input_modalities: ['image'],
      output_modalities: ['image'],
      options: {},
      local: true,
    },
    config_schema: {
      output_format: {
        type: 'enum',
        values: ['png', 'jpg', 'jpeg', 'webp', 'gif'],
        default: 'png',
        user_visible: true,
        admin_editable: true,
        description_zh: '輸出圖片格式',
      },
      max_width: {
        type: 'integer',
        min: 1,
        max: 8192,
        default: null,
        user_visible: true,
        admin_editable: true,
        description_zh: '可選最大寬度（px）',
      },
      max_height: {
        type: 'integer',
        min: 1,
        max: 8192,
        default: null,
        user_visible: true,
        admin_editable: true,
        description_zh: '可選最大高度（px）',
      },
    },
    search_tags: ['image', 'convert', 'local_tool'],
    legacy_route_keys: [],
    display_name: 'Local image converter',
    display_name_zh: '本地工具 · 圖片轉檔',
    note: 'Format/size conversion only. Not generative.',
  },
  'tool.video_processor': {
    runware_model_id: null,
    capability: 'utility',
    kind: 'local_tool',
    logical_model_id: null,
    context_window: null,
    bindings: [],
    rate_card_ids: ['tool.video_process.per_job'],
    abilities: {
      vision: false,
      thinking: false,
      structured_output: false,
      tool_use: false,
      input_modalities: ['video', 'audio'],
      output_modalities: ['video'],
      options: {},
      local: true,
    },
    config_schema: {
      output_container: {
        type: 'enum',
        values: ['mp4', 'webm', 'mov'],
        default: 'mp4',
        user_visible: true,
        admin_editable: true,
        description_zh: '輸出容器',
      },
      video_codec: {
        type: 'enum',
        values: ['h264', 'h265', 'vp9', 'copy'],
        default: 'h264',
        user_visible: false,
        admin_editable: true,
        description_zh: '視訊編碼（copy＝不重編碼）',
      },
      audio_codec: {
        type: 'enum',
        values: ['aac', 'opus', 'mp3', 'copy', 'none'],
        default: 'aac',
        user_visible: false,
        admin_editable: true,
        description_zh: '音訊編碼（none＝靜音輸出）',
      },
    },
    search_tags: ['video', 'mux', 'transcode', 'local_tool'],
    legacy_route_keys: [],
    display_name: 'Local video processor',
    display_name_zh: '本地工具 · 影片處理',
    note: 'Deterministic mux/transcode/merge. Not generative AI.',
  },
};

// --- rate cards (flat per job; product fees, not 2× AI cost) ---
catalog.rate_cards = catalog.rate_cards || {};
catalog.rate_cards['tool.document_assemble.per_job'] = {
  unit: 'job',
  credits_per_unit_block: 10,
  unit_block_size: 1,
  markup_baked_in: true,
  basis: 'flat_local_tool',
  provisional: false,
  note: '文件組裝員 flat 10 Credits／job（定稿組裝；非 AI）。2026-07-29',
  formula: 'flat_fee',
};
catalog.rate_cards['tool.image_convert.per_job'] = {
  unit: 'job',
  credits_per_unit_block: 2,
  unit_block_size: 1,
  markup_baked_in: true,
  basis: 'flat_local_tool',
  provisional: false,
  note: '圖片轉檔員 flat 2 Credits／job（格式／尺寸轉換）。2026-07-29',
  formula: 'flat_fee',
};
catalog.rate_cards['tool.video_process.per_job'] = {
  unit: 'job',
  credits_per_unit_block: 5,
  unit_block_size: 1,
  markup_baked_in: true,
  basis: 'flat_local_tool',
  provisional: false,
  note: '影片處理員 flat 5 Credits／job（mux／轉碼／合併）。2026-07-29',
  formula: 'flat_fee',
};
// Keep utility.included for historical quotes; mark retired for new workers.
if (catalog.rate_cards['utility.included']) {
  catalog.rate_cards['utility.included'].note =
    'RETIRED for new local_tool families — was 0 Credits catch-all. Prefer tool.*.per_job flat cards.';
}

catalog.price_profile_map = catalog.price_profile_map || {};
catalog.price_profile_map.tool_document_assemble = ['tool.document_assemble.per_job'];
catalog.price_profile_map.tool_image_convert = ['tool.image_convert.per_job'];
catalog.price_profile_map.tool_video_process = ['tool.video_process.per_job'];

// --- model routes ---
Object.assign(catalog.model_routes, TOOL_ROUTES);
// Retire catch-all tool.local as pointer note (keep key for legacy readers)
catalog.model_routes['tool.local'] = {
  ...(catalog.model_routes['tool.local'] || {}),
  runware_model_id: null,
  capability: 'utility',
  kind: 'local_tool',
  logical_model_id: null,
  context_window: null,
  bindings: [],
  rate_card_ids: ['tool.document_assemble.per_job'],
  abilities: {
    vision: false,
    thinking: false,
    structured_output: false,
    tool_use: false,
    input_modalities: ['text', 'image'],
    output_modalities: ['document', 'video', 'audio'],
    options: {},
    local: true,
  },
  config_schema: {},
  search_tags: ['utility', 'local', 'legacy', 'local_tool'],
  legacy_route_keys: ['utility.local', 'lm.utility-local'],
  display_name: 'Local utility tool (legacy)',
  display_name_zh: '本地工具（舊 catch-all；請改用三個產品族）',
  note: 'LEGACY catch-all. Prefer tool.document_assembler / tool.image_converter / tool.video_processor.',
  retired: true,
  retired_reason: 'Split into 3 product-family local_tool routes (2026-07-29).',
};

// --- workers ---
catalog.workers = catalog.workers.filter((w) => !OLD_IDS.has(w.id));
// Insert new workers near former utility slot (after video_generator / before clerks if possible)
const insertAfter = catalog.workers.findIndex((w) =>
  w.id.startsWith('voice_actor.'),
);
if (insertAfter >= 0) {
  catalog.workers.splice(insertAfter + 1, 0, ...NEW_WORKERS);
} else {
  catalog.workers.push(...NEW_WORKERS);
}

// --- v0 roster ---
catalog.v0_roster_ids = (catalog.v0_roster_ids || [])
  .filter((id) => !OLD_IDS.has(id))
  .map((id) => id);
for (const id of [
  'document_assembler.utility.local',
  'image_converter.utility.local',
  'video_processor.utility.local',
]) {
  if (!catalog.v0_roster_ids.includes(id)) catalog.v0_roster_ids.push(id);
}
// Keep roster count honest: was 12 with 1 utility; now 12-1+3 = 14 if we keep all interns
// Original had format_converter only in v0; document_compiler/video_editor were non-v0.
// Replace format_converter with document_assembler; add image + video as v0 extras → 14
catalog.v0_roster_count = catalog.v0_roster_ids.length;

// --- crews ---
for (const crew of catalog.crews || []) {
  for (const step of crew.steps || []) {
    if (OLD_IDS.has(step.worker_id) || step.worker_id === 'format_converter.utility') {
      step.worker_id = 'document_assembler.utility.local';
      step.worker_display_name = '文件組裝員';
      step.worker_person_name = 'Mr Bind';
      step.tier = 'utility';
      step.model_route = 'tool.document_assembler';
      step.runware_model_id = null;
      step.legacy_worker_id = step.legacy_worker_id || 'format_converter.utility';
    }
    if (
      step.worker_id === 'video_editor.utility' ||
      step.worker_id === 'video_editor.utility.utility-local'
    ) {
      step.worker_id = 'video_processor.utility.local';
      step.worker_display_name = '影片處理員';
      step.model_route = 'tool.video_processor';
    }
  }
  if (crew.id === 'official.snow-scene-short') {
    for (const step of crew.steps || []) {
      if (step.worker_id === 'animator.mid.seedance-2.0-fast' && Array.isArray(step.internal_chain)) {
        step.internal_chain = step.internal_chain.map((s) =>
          String(s).includes('utility.local')
            ? 'tool.video_processor → mute + BGM mux（影片處理員）'
            : s,
        );
      }
    }
  }
  if (crew.id === 'official.structured-pdf-studio') {
    // Update estimated if present — add assembler 10 credits note via field
    crew.local_tool_step = 'document_assembler.utility.local';
  }
}

// Stub official crew: short-video → video processor (catalog hook; may be non-executable until runtime)
const hasMuxCrew = (catalog.crews || []).some((c) => c.id === 'official.short-video-mux');
if (!hasMuxCrew) {
  catalog.crews.push({
    id: 'official.short-video-mux',
    title: '短片後處理（mux）',
    title_en: 'Short Video Mux',
    executable: false,
    output_artifact_type: 'video_mp4',
    estimated_credits_standard: 5,
    note: 'Stub official path: generative clip → video_processor.utility.local. Executable when local tool runtime ships.',
    steps: [
      {
        step_order: 1,
        worker_id: 'video_generator.junior.seedance-2.0-mini',
        worker_display_name: '視頻生成師',
        worker_person_name: 'Mr Clip',
        legacy_worker_id: 'video_generator.standard',
      },
      {
        step_order: 2,
        worker_id: 'video_processor.utility.local',
        worker_display_name: '影片處理員',
        worker_person_name: 'Ms Edit',
        model_route: 'tool.video_processor',
        runware_model_id: null,
        legacy_worker_id: 'video_editor.utility',
      },
    ],
  });
}

// --- migration map ---
catalog.worker_id_migration = catalog.worker_id_migration || { map: {} };
catalog.worker_id_migration.map = {
  ...catalog.worker_id_migration.map,
  'format_converter.utility': 'document_assembler.utility.local',
  'format_converter.utility.utility-local': 'document_assembler.utility.local',
  'document_compiler.utility': 'document_assembler.utility.local',
  'document_compiler.utility.utility-local': 'document_assembler.utility.local',
  'video_editor.utility': 'video_processor.utility.local',
  'video_editor.utility.utility-local': 'video_processor.utility.local',
};
catalog.worker_id_migration.note =
  (catalog.worker_id_migration.note || '') +
  ' Local tools split 2026-07-29: document_assembler / image_converter / video_processor.';

// --- version / notes ---
catalog.catalog_version = VERSION;
catalog.provider_note =
  `2026-07-29 local-tool-families-v1: Replaced utility-local catch-all with 3 product-family local_tool workers ` +
  `(document_assembler 10cr/job, image_converter 2cr/job, video_processor 5cr/job). ` +
  `Routes: tool.document_assembler / tool.image_converter / tool.video_processor. ` +
  `No AI logical_model_id. Prior: OpenRouter+Runware dual bindings; interns = OR :free only.`;

catalog.pricing_research = catalog.pricing_research || {};
catalog.pricing_research.local_tool = [
  'tool.document_assembler',
  'tool.image_converter',
  'tool.video_processor',
];
catalog.pricing_research.local_tool_flat_fees = {
  'tool.document_assemble.per_job': 10,
  'tool.image_convert.per_job': 2,
  'tool.video_process.per_job': 5,
  note: 'Product flat fees (not AI 2× formula). utility.included retired for new workers.',
};
catalog.pricing_research.retired_workers = [...OLD_IDS];

writeFileSync(catalogPath, JSON.stringify(catalog, null, 2) + '\n');
console.log(
  JSON.stringify(
    {
      catalog_version: catalog.catalog_version,
      workers: catalog.workers.length,
      removed: [...OLD_IDS],
      added: NEW_WORKERS.map((w) => w.id),
      v0_roster_count: catalog.v0_roster_count,
      crews: (catalog.crews || []).map((c) => c.id),
    },
    null,
    2,
  ),
);
