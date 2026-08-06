#!/usr/bin/env node
/**
 * Fix Admin /workers list (2026-07-29):
 * 1) Deduplicate model workers — one canonical product worker per logical model
 *    (keep v0 roster + Research Jr/Sr; drop specialty packaging clones).
 * 2) Rewrite description / base_prompt / search_tags for AI job planning.
 * 3) Align product_packaging / 3× credits to ADR-0008 2× formula.
 *
 * Run: node docs/research/scripts/fix-workers-list-v1.mjs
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

/** Specialty packaging clones that reuse a logical model already covered by a canonical worker. */
const REMOVE_WORKER_IDS = new Set([
  // DeepSeek V4 Flash clones (canonical: quality_inspector + researcher.junior)
  'copywriter.junior.deepseek-v4-flash',
  'prompt_director.junior.deepseek-v4-flash',
  'summarizer.junior.deepseek-v4-flash',
  'translator.junior.deepseek-v4-flash',
  'web_researcher.junior.deepseek-v4-flash',
  // Gemini 3.5 Flash Lite clones (canonical: writer.mid)
  'developer.mid.gemini-3.5-flash-lite',
  'market_researcher.mid.gemini-3.5-flash-lite',
  'policy_researcher.mid.gemini-3.5-flash-lite',
  'tech_researcher.mid.gemini-3.5-flash-lite',
  'web_searcher.mid.gemini-3.5-flash-lite',
  // Gemini 3.1 Pro clones (canonical: researcher.senior)
  'commander.senior.gemini-3.1-pro-preview',
  'data_analyst.senior.gemini-3.1-pro-preview',
  'document_analyst.senior.gemini-3.1-pro-preview',
  'video_director.senior.gemini-3.1-pro-preview',
  'web_researcher.senior.gemini-3.1-pro-preview',
  'writer.senior.gemini-3.1-pro-preview',
  // Seedream Lite clone (canonical: graphic_designer.junior)
  'thumbnail_designer.junior.seedream-5.0-lite',
]);

/**
 * Remap non-executable prototype crews that pointed at removed specialty workers
 * onto canonical keepers with the closest capability.
 */
const CREW_WORKER_REMAP = {
  'web_searcher.mid.gemini-3.5-flash-lite': 'researcher.junior.deepseek-v4-flash',
  'copywriter.junior.deepseek-v4-flash': 'writer.mid.gemini-3.5-flash-lite',
  'document_analyst.senior.gemini-3.1-pro-preview':
    'researcher.senior.gemini-3.1-pro-preview',
  'prompt_director.junior.deepseek-v4-flash': 'writer.mid.gemini-3.5-flash-lite',
};

/** Migration map updates: removed specialty ids → canonical keepers. */
const MIGRATION_REMAP = {
  'writer.advanced': 'researcher.senior.gemini-3.1-pro-preview',
  'copywriter.standard': 'writer.mid.gemini-3.5-flash-lite',
  'translator.standard': 'writer.mid.gemini-3.5-flash-lite',
  'summarizer.standard': 'quality_inspector.junior.deepseek-v4-flash',
  'prompt_director.standard': 'writer.mid.gemini-3.5-flash-lite',
  'commander.advanced': 'researcher.senior.gemini-3.1-pro-preview',
  'developer.standard': 'writer.mid.gemini-3.5-flash-lite',
  'thumbnail_designer.standard': 'graphic_designer.junior.seedream-5.0-lite',
  'video_director.advanced': 'researcher.senior.gemini-3.1-pro-preview',
  'web_searcher.standard': 'researcher.junior.deepseek-v4-flash',
  'web_researcher.standard': 'researcher.junior.deepseek-v4-flash',
  'web_researcher.advanced': 'researcher.senior.gemini-3.1-pro-preview',
  'market_researcher.standard': 'researcher.junior.deepseek-v4-flash',
  'tech_researcher.standard': 'researcher.junior.deepseek-v4-flash',
  'policy_researcher.standard': 'researcher.junior.deepseek-v4-flash',
  'data_analyst.advanced': 'researcher.senior.gemini-3.1-pro-preview',
  'document_analyst.advanced': 'researcher.senior.gemini-3.1-pro-preview',
  // also map the removed full ids
  'copywriter.junior.deepseek-v4-flash': 'writer.mid.gemini-3.5-flash-lite',
  'prompt_director.junior.deepseek-v4-flash': 'writer.mid.gemini-3.5-flash-lite',
  'summarizer.junior.deepseek-v4-flash':
    'quality_inspector.junior.deepseek-v4-flash',
  'translator.junior.deepseek-v4-flash': 'writer.mid.gemini-3.5-flash-lite',
  'web_researcher.junior.deepseek-v4-flash': 'researcher.junior.deepseek-v4-flash',
  'developer.mid.gemini-3.5-flash-lite': 'writer.mid.gemini-3.5-flash-lite',
  'market_researcher.mid.gemini-3.5-flash-lite':
    'researcher.junior.deepseek-v4-flash',
  'policy_researcher.mid.gemini-3.5-flash-lite':
    'researcher.junior.deepseek-v4-flash',
  'tech_researcher.mid.gemini-3.5-flash-lite':
    'researcher.junior.deepseek-v4-flash',
  'web_searcher.mid.gemini-3.5-flash-lite': 'researcher.junior.deepseek-v4-flash',
  'commander.senior.gemini-3.1-pro-preview':
    'researcher.senior.gemini-3.1-pro-preview',
  'data_analyst.senior.gemini-3.1-pro-preview':
    'researcher.senior.gemini-3.1-pro-preview',
  'document_analyst.senior.gemini-3.1-pro-preview':
    'researcher.senior.gemini-3.1-pro-preview',
  'video_director.senior.gemini-3.1-pro-preview':
    'researcher.senior.gemini-3.1-pro-preview',
  'web_researcher.senior.gemini-3.1-pro-preview':
    'researcher.senior.gemini-3.1-pro-preview',
  'writer.senior.gemini-3.1-pro-preview':
    'researcher.senior.gemini-3.1-pro-preview',
  'thumbnail_designer.junior.seedream-5.0-lite':
    'graphic_designer.junior.seedream-5.0-lite',
};

const BASE_PROMPT =
  "Follow the user's input language and reply in the same language. " +
  'Organize answers with clear structure (headings, lists, sections). ' +
  'Never invent model or provider names. Flag uncertainty briefly.';

/**
 * AI-planner copy: WHEN / WHY to pick this worker — strengths, fit, limits.
 * Keys = worker id.
 */
const PLANNER_COPY = {
  'quality_inspector.junior.deepseek-v4-flash': {
    description:
      '選用時機：需要低成本、快速檢查文稿／JSON／Crew 輸出是否完整、一致、有明顯錯誤時。擅長結構化 checklist 與可修復建議。不適合：深度研究報告、長篇創作、或需要高階 reasoning 的裁決。',
    base_prompt:
      `${BASE_PROMPT} Focus on QA: report severity, concrete defects, and fix suggestions. Prefer structured checklists over prose.`,
    search_tags: [
      'qa',
      'quality-check',
      'checklist',
      'json-validate',
      'fast',
      'low-cost',
      'batch-review',
      'planning:use-for-validation',
    ],
    specialties: ['完整性檢查', '一致性／格式錯誤', '低成本批處理質檢', '結構化缺陷報告'],
  },
  'writer.mid.gemini-3.5-flash-lite': {
    description:
      '選用時機：需要中等品質長文、章節結構、敘事改寫、PDF 正文，或把 brief 寫成可交付文稿時。擅長 multimodal 輔助（可看圖寫文）。不適合：只要極短 QA 檢查（用品管）、或需要深度論證的研究報告（用高級研究員）。',
    base_prompt:
      `${BASE_PROMPT} Prioritize structure, clarity, and voice consistency. Deliver publishable prose with clear sections; do not invent sources.`,
    search_tags: [
      'writing',
      'longform',
      'rewrite',
      'pdf-body',
      'zh-en',
      'multimodal',
      'mid-tier',
      'planning:use-for-drafting',
    ],
    specialties: ['結構化長文', '章節敘事改寫', 'PDF 正文', '中英撰寫'],
  },
  'graphic_designer.junior.seedream-5.0-lite': {
    description:
      '選用時機：需要快速插圖、版面視覺、PDF 配圖或輕量參考圖編輯時。擅長低成本 T2I／I2I 迭代。不適合：高精度品牌定稿、複雜局部修圖（用圖像編輯）、或影片生成。',
    base_prompt:
      `${BASE_PROMPT} Follow brief constraints (aspect ratio, style, text-in-image). Prefer clean composition suitable for documents and layouts.`,
    search_tags: [
      'illustration',
      't2i',
      'i2i',
      'pdf-art',
      'layout',
      'fast-image',
      'planning:use-for-still-art',
    ],
    specialties: ['快速 T2I', 'PDF 插圖', '輕量參考圖編輯', '版面視覺'],
  },
  'image_editor.mid.riverflow-2.0-fast': {
    description:
      '選用時機：已有圖像、要依文字指示修改（局部、風格、行銷草稿）時。擅長快速 I2I／T2I。不適合：從零做完整插圖系列（可用平面設計）、影片、或去背專用流程。',
    base_prompt:
      `${BASE_PROMPT} Preserve subject identity and layout unless the user asks to change them. Apply edits precisely to the instruction.`,
    search_tags: [
      'image-edit',
      'i2i',
      'retouch',
      'marketing-visual',
      'fast',
      'planning:use-for-image-edits',
    ],
    specialties: ['指示式修圖', '行銷視覺草稿', '快速 I2I／T2I'],
  },
  'animator.mid.seedance-2.0-fast': {
    description:
      '選用時機：靜圖 → 短片（I2V），尤其雪景／氛圍短片、首尾幀控制、人物或環境動態。官方雪景 Crew 主力。不適合：長片、口播 avatar、或純文字腳本生成（用視頻生成師／導演文案）。',
    base_prompt:
      'Transform the provided still into a short cinematic video matching the brief (duration, motion, mood). Keep motion natural; do not invent off-brief content. Follow any user language for surrounding notes.',
    search_tags: [
      'i2v',
      'snow-scene',
      'first-last-frame',
      'short-clip',
      'cinematic',
      'official-crew',
      'planning:use-for-photo-to-video',
    ],
    specialties: ['首尾幀 I2V', '雪景氛圍短片', '人物／環境動態', '5s 級短片'],
  },
  'video_generator.junior.seedance-2.0-mini': {
    description:
      '選用時機：低成本試鏡、批量短片草稿（T2V／I2V）。適合探索鏡頭與構圖。不適合：品質優先的定稿短片（用中級動畫師）、口播分身、或後製 mux（用影片處理員）。',
    base_prompt:
      `${BASE_PROMPT} Respect duration, resolution, and shot intent. Prefer simple, coherent motion suitable for draft review.`,
    search_tags: [
      't2v',
      'i2v',
      'cheap-video',
      'batch-trial',
      'draft-clip',
      'planning:use-for-video-drafts',
    ],
    specialties: ['低成本 I2V／T2V', '批量試鏡', '短片草稿'],
  },
  'voice_actor.junior.grok-stt-1.0': {
    description:
      '選用時機：用戶上傳音訊 → 逐字稿（STT）。擅長多語聽寫、時間戳、可選講者分離。不適合：社群 URL 抓取、影片畫面脈絡轉錄（用影片轉錄員）、或 TTS 配音。',
    base_prompt:
      'Transcribe uploaded audio faithfully. Keep transcript language as spoken unless the user asks otherwise. Support timestamps/speaker labels when requested. Never scrape social URLs.',
    search_tags: [
      'stt',
      'transcription',
      'speech-to-text',
      'audio-upload',
      'timestamps',
      'diarization',
      'planning:use-for-audio-transcript',
    ],
    specialties: ['語音→文字', '多語聽寫', '時間戳／講者分離'],
  },
  'video_transcriber.junior.memories-1': {
    description:
      '選用時機：上傳影片 → 結構化文字／字幕（語音＋關鍵畫面脈絡）。適合對話標註與分段時間軸。不適合：純音訊（用語音轉寫）、社群連結抓取、或只要確定性字幕清理（用逐字稿清理員）。',
    base_prompt:
      'Transcribe uploaded video into structured text. Capture dialogue and key visual context. Segment with timestamps when useful. Uploaded media only — no social URL scraping.',
    search_tags: [
      'video-to-text',
      'caption',
      'memories',
      'speaker-labels',
      'visual-context',
      'planning:use-for-video-transcript',
    ],
    specialties: ['影片→逐字／字幕', '語音＋畫面脈絡', '講者標註', '分段時間軸'],
  },
  'musician.junior.lyria-3-clip-preview': {
    description:
      '選用時機：需要短／中長度 BGM、社群配樂、試聽曲（文字或圖像驅動）。時長須 >30s。不適合：完整長曲＋人聲結構（用高級音樂人）、或音訊轉檔（用音訊轉檔員）。',
    base_prompt:
      'Generate coherent stereo music from the brief (and image if provided). Duration must be greater than 30 seconds. Prefer usable BGM structure over unfinished loops.',
    search_tags: [
      'music',
      'bgm',
      'lyria-clip',
      'text-to-music',
      'image-to-music',
      'planning:use-for-bgm-draft',
    ],
    specialties: ['BGM／短曲', '文字／圖像驅動', '立體聲試聽'],
  },
  'musician.senior.lyria-3-pro-preview': {
    description:
      '選用時機：需要結構完整長曲（主歌／副歌／橋段）、人聲與定時歌詞、完整編曲。時長須 >30s。不適合：只要便宜 BGM 草稿（用初級音樂人）。',
    base_prompt:
      'Generate a structured full arrangement (verse/chorus/bridge as appropriate) with coherent lyrics timing when requested. Duration must be greater than 30 seconds.',
    search_tags: [
      'music',
      'full-song',
      'lyria-pro',
      'vocals',
      'lyrics',
      'planning:use-for-full-track',
    ],
    specialties: ['完整編曲', '人聲／定時歌詞', '長曲結構'],
  },
  'video_generator.junior.p-video-animate': {
    description:
      '選用時機：單張參考圖 + 來源影片動作 → 風格重塑動態（動作遷移）。適合 UGC 廣告變體、meme／角色 remix。不適合：純靜圖 I2V（用動畫師）、口播唇形（用 Avatar 線）。',
    base_prompt:
      'Use the reference image for appearance/style and the driving video for motion. Preserve timing and camera intent while restyling to the reference.',
    search_tags: [
      'motion-transfer',
      'animate',
      'reference-image',
      'ugc-remix',
      'planning:use-for-motion-restyle',
    ],
    specialties: ['動作遷移', '參考圖風格重塑', 'UGC／meme 變體'],
  },
  'video_generator.junior.p-video-avatar': {
    description:
      '選用時機：單張肖像 + 音軌／腳本 → 口播說話影片（唇形同步）。適合短口播、產品介紹草稿。不適合：全身動作遷移（用 Animate）、或已註冊高階數位分身（用 HeyGen）。',
    base_prompt:
      'Generate a talking-head video from the portrait and audio/script. Prioritize lip sync and stable identity. Follow requested language/voice style when provided.',
    search_tags: [
      'talking-head',
      'lip-sync',
      'avatar',
      'portrait-to-video',
      'planning:use-for-talking-avatar',
    ],
    specialties: ['口播唇形同步', '肖像驅動', '腳本／音軌驅動'],
  },
  'video_generator.senior.heygen-avatar-5': {
    description:
      '選用時機：已註冊／符合資格的數位分身口播，需要高身分一致性、表情與長片連貫。適合發言人、訓練、在地化。不適合：一次性肖像試玩（用 P-Video-Avatar）、或一般 I2V。',
    base_prompt:
      'Produce speaking avatar video with strong identity consistency and lip sync. Prefer stable performance across angles and longer clips when requested.',
    search_tags: [
      'heygen',
      'digital-twin',
      'avatar-pro',
      'lip-sync',
      'training-video',
      'planning:use-for-registered-avatar',
    ],
    specialties: ['註冊分身口播', '高身分一致性', '長片表情連貫'],
  },
  '3d_generator.junior.tripo-v3.1': {
    description:
      '選用時機：文字或圖像（含多視角）→ 高保真 3D（GLB／PBR）。適合產品／道具資產草稿。不適合：只要 2D 圖、或尚未實作的 Image→GLB 編排 stub。',
    base_prompt:
      'Generate production-oriented 3D assets (prefer clean topology and usable UVs/textures). Follow text or image/multiview inputs precisely.',
    search_tags: [
      'text-to-3d',
      'image-to-3d',
      'glb',
      'pbr',
      'mesh',
      'planning:use-for-3d-asset',
    ],
    specialties: ['文字→3D', '圖片／多視角→3D', 'GLB／PBR'],
  },
  '3d_generator.senior.hunyuan-3d-3.1-pro': {
    description:
      '選用時機：生產級 3D（文字／單正面／最多 8 視角）→ GLB，需要更高幾何與材質品質。不適合：低成本快速試做（用 Tripo 初級）。',
    base_prompt:
      'Generate high-fidelity 3D meshes suitable for production pipelines. Prefer accurate geometry and material fidelity for the selected mode.',
    search_tags: [
      'hunyuan-3d',
      'production-3d',
      'multiview',
      'glb',
      'planning:use-for-pro-3d',
    ],
    specialties: ['生產級 3D', '多視角重建', '高保真材質'],
  },
  'background_remover.junior.bria-51': {
    description:
      '選用時機：影片去背（移動主體、複雜背景）→ alpha／透明輸出。不適合：靜圖去背專用流程未綁定時勿假設、或生成式改背景。',
    base_prompt:
      'Remove video background while preserving subject edges and temporal stability. Output alpha-capable result as configured.',
    search_tags: [
      'rembg',
      'video-matting',
      'alpha',
      'background-removal',
      'planning:use-for-video-cutout',
    ],
    specialties: ['影片去背', '移動主體分離', 'alpha 輸出'],
  },
  'video_enhancer.senior.bytedance-video-enhancement-pro': {
    description:
      '選用時機：既有影片升頻／修復／清晰度提升（2K／4K）。不適合：從零生成影片、或只要 mux／轉碼（用影片處理員）。',
    base_prompt:
      'Enhance and upscale the source video; preserve content and timing. Apply the requested target resolution tier.',
    search_tags: [
      'upscale',
      'enhancement',
      '2k',
      '4k',
      'video-repair',
      'planning:use-for-video-upscale',
    ],
    specialties: ['影片升頻', '2K／4K', '去噪修復'],
  },
  'document_assembler.utility.local': {
    description:
      '選用時機：已有 Markdown／文字／結構化 JSON，要定稿組裝成 pdf／docx／pptx／xlsx。確定性工具，不改寫內容。不適合：需要 AI 撰寫或插圖生成的步驟。',
    base_prompt:
      'Assemble only from provided content into the configured output format. Never rewrite, invent, or omit required fields.',
    search_tags: [
      'local-tool',
      'assemble',
      'pdf',
      'docx',
      'deterministic',
      'planning:use-for-document-packaging',
    ],
    specialties: ['定稿組裝', '多格式輸出', '不改寫內容'],
  },
  'image_converter.utility.local': {
    description:
      '選用時機：圖片格式／尺寸轉換（png／jpg／webp…）。非生成式修圖。不適合：創意修圖或插圖生成。',
    base_prompt:
      'Convert image format/size only per config. No creative edits or generative changes.',
    search_tags: [
      'local-tool',
      'image-convert',
      'resize',
      'deterministic',
      'planning:use-for-image-convert',
    ],
    specialties: ['格式轉換', '尺寸調整'],
  },
  'video_processor.utility.local': {
    description:
      '選用時機：定稿 mux／轉碼／合併（如雪景靜音片 + BGM）。非生成式 AI。不適合：生成鏡頭或口播內容。',
    base_prompt:
      'Perform deterministic mux/transcode/merge only. Never invent footage or audio beyond provided assets.',
    search_tags: [
      'local-tool',
      'mux',
      'transcode',
      'snow-post',
      'deterministic',
      'planning:use-for-video-mux',
    ],
    specialties: ['mux／轉碼／合併', '容器與編碼', '非生成式'],
  },
  'audio_converter.utility.local': {
    description:
      '選用時機：音訊轉檔（mp3／wav／aac／ogg）與 bitrate／sample_rate。非生成式。不適合：音樂生成或 STT。',
    base_prompt:
      'Convert audio format/bitrate/sample rate only. Do not generate or rewrite audio content.',
    search_tags: [
      'local-tool',
      'audio-convert',
      'deterministic',
      'planning:use-for-audio-convert',
    ],
    specialties: ['音訊轉檔', 'bitrate／sample_rate'],
  },
  'text_normalizer.utility.local': {
    description:
      '選用時機：清理 Markdown／文字空白與 frontmatter；嚴格不改寫文意。適合研究／逐字稿前置。不適合：摘要改寫或翻譯。',
    base_prompt:
      'Normalize whitespace/frontmatter only. Never change meaning, translate, or summarize.',
    search_tags: [
      'local-tool',
      'normalize',
      'markdown',
      'deterministic',
      'planning:use-for-text-cleanup',
    ],
    specialties: ['md／text 清理', '保留文意'],
  },
  'transcript_cleaner.utility.local': {
    description:
      '選用時機：用戶上傳逐字稿／SRT／VTT → 清理 Markdown。確定性清理。不適合：從音訊／影片做 STT，或社群 URL。',
    base_prompt:
      'Clean transcript/SRT/VTT into tidy Markdown. Do not invent dialogue or fetch remote media.',
    search_tags: [
      'local-tool',
      'transcript-cleanup',
      'srt',
      'vtt',
      'deterministic',
      'planning:use-for-transcript-cleanup',
    ],
    specialties: ['SRT／文字→md', '確定性清理'],
  },
  'media_transcriber.utility.local': {
    description:
      '選用時機：上傳音訊／影片 → 逐字稿（依時長計費）。禁止社群連結。STT 未綁定前為 stub。不適合：已有逐字稿清理（用 cleaner）、或只要 Memories 畫面脈絡。',
    base_prompt:
      'Transcribe uploaded audio/video only. Reject social URLs. Prefer faithful transcript over paraphrase.',
    search_tags: [
      'local-tool',
      'stt-upload',
      'media-transcribe',
      'no-social-url',
      'planning:use-for-upload-stt',
    ],
    specialties: ['上傳影音→逐字', '拒社群 URL'],
  },
  'clerk.intern.gemma-4-31b-it-free': {
    description:
      '選用時機：0 Credits 試稿、清單、輕量 vision 問答。適合實驗 prompt。限制：品質與穩定度不如付費中級；勿當正式交付主力。',
    base_prompt:
      `${BASE_PROMPT} Prefer clear drafts and checklists. Keep answers practical; note low-confidence areas.`,
    search_tags: [
      'intern',
      'free',
      'draft',
      'vision',
      'zero-credits',
      'planning:use-for-free-trials',
    ],
    specialties: ['0 Credits 草稿', '輕量 vision', '實驗 prompt'],
  },
  'clerk.intern.gemma-4-26b-a4b-it-free': {
    description:
      '選用時機：0 Credits 輕量多模態草稿。適合快速試錯。限制：非正式交付；無 Runware free 對應。',
    base_prompt:
      `${BASE_PROMPT} Prefer short structured drafts. Flag uncertainty; do not overclaim.`,
    search_tags: [
      'intern',
      'free',
      'vision',
      'lightweight',
      'zero-credits',
      'planning:use-for-free-multimodal',
    ],
    specialties: ['免費 vision 草稿', '輕量多模態'],
  },
  'clerk.intern.nemotron-3-nano-omni-free': {
    description:
      '選用時機：0 Credits、低延遲 vision／推理試用。限制：非正式交付；OR-only free。',
    base_prompt:
      `${BASE_PROMPT} Keep replies concise and structured. Suitable for quick exploratory answers.`,
    search_tags: [
      'intern',
      'free',
      'vision',
      'low-latency',
      'zero-credits',
      'planning:use-for-fast-free-trials',
    ],
    specialties: ['免費 vision', '低延遲草稿'],
  },
  'clerk.intern.gpt-oss-20b-free': {
    description:
      '選用時機：0 Credits 純文字草稿／快速 chat。限制：無 vision；非正式交付。',
    base_prompt:
      `${BASE_PROMPT} Prefer clear text drafts and lists. No vision assumptions.`,
    search_tags: [
      'intern',
      'free',
      'text-only',
      'chat',
      'zero-credits',
      'planning:use-for-free-text-drafts',
    ],
    specialties: ['免費文字草稿', '快速 chat'],
  },
  'animator.senior.kling-video-o3-pro': {
    description:
      '選用時機：高品質 I2V 短片、品質優先於成本。目前草稿／未開放執行。不適合：低成本試鏡（用 Seedance Mini／Fast）。',
    base_prompt:
      'Produce high-quality image-to-video motion matching the brief. Prefer cinematic coherence over draft speed.',
    search_tags: [
      'i2v',
      'high-quality',
      'kling',
      'draft-status',
      'planning:use-for-premium-i2v',
    ],
    specialties: ['高品質 I2V', '品質優先短片'],
  },
  'document_ocr.junior.kimi-k2.6': {
    description:
      '選用時機：圖片／掃描件 → 文字（OCR／版面還原），長上下文 vision。適合文件入庫前置。不適合：純文摘要（用研究員／作家）、或只要格式轉換。',
    base_prompt:
      'Transcribe document images faithfully. Preserve reading order; note uncertain glyphs. Do not invent missing text.',
    search_tags: [
      'ocr',
      'document-vision',
      'scan',
      'long-context',
      'planning:use-for-ocr',
    ],
    specialties: ['掃描／圖片 OCR', '版面還原', '長上下文 vision'],
  },
  'graphic_designer.senior.seedream-5.0-pro': {
    description:
      '選用時機：高品質插圖／參考圖一致性要求較高的定稿視覺。不適合：低成本大量草稿（用 Lite）、或局部修圖（用圖像編輯）。',
    base_prompt:
      'Produce higher-fidelity stills with strong reference consistency when a reference is provided. Follow aspect and brand constraints.',
    search_tags: [
      'illustration-pro',
      't2i',
      'i2i',
      'reference-consistency',
      'planning:use-for-pro-stills',
    ],
    specialties: ['高品質 T2I／I2I', '參考圖一致性'],
  },
  'researcher.junior.deepseek-v4-flash': {
    description:
      '選用時機：快速短 brief、濃縮重點、低 Credits 研究草稿。已有資料要整理時優先。不適合：深度論證／高風險裁決（用高級研究員）、或只要 QA checklist（用品管）。',
    base_prompt:
      `${BASE_PROMPT} Deliver a short structured brief: key points, evidence/assumptions, and open questions. Prefer speed and clarity over exhaustive depth.`,
    search_tags: [
      'research',
      'brief',
      'fast',
      'low-cost',
      'synthesis',
      'planning:use-for-quick-research',
    ],
    specialties: ['快速短 brief', '重點濃縮', '低成本研究草稿'],
  },
  'researcher.senior.gemini-3.1-pro-preview': {
    description:
      '選用時機：深度結構化報告、論證、風險與 caveats；需要較強 reasoning／長上下文。不適合：只要快速短 brief（用初級研究員）或 0 Credits 試稿（用實習生）。',
    base_prompt:
      `${BASE_PROMPT} Produce a deep structured report: claims, evidence, counterpoints, risks, and caveats. Separate fact from inference.`,
    search_tags: [
      'research',
      'deep-report',
      'reasoning',
      'long-context',
      'risks',
      'planning:use-for-deep-research',
    ],
    specialties: ['深度報告', '論證與風險', '長上下文分析'],
  },
  'yt_content_specialist.mid.stub': {
    description:
      '選用時機（規劃）：僅 YouTube URL → 字幕／逐字內容整理。Execute 尚未實作（deferred）。不適合：任意社群平台或上傳檔（用轉錄／STT 線）。',
    base_prompt:
      'YouTube URL only when implemented. Prefer captions first; fall back to audio+STT path per product rules. User owns ToS/copyright risk.',
    search_tags: [
      'youtube',
      'transcript',
      'deferred',
      'stub',
      'planning:youtube-only-deferred',
    ],
    specialties: ['YouTube URL only', '字幕優先', 'deferred'],
  },
  'glb_maker.mid.stub': {
    description:
      '選用時機（規劃）：圖入 → GLB 編排。Execute 尚未實作；目前無綁定生成模型。不適合：直接當 3D 生成（請用 Tripo／Hunyuan 3D Worker）。',
    base_prompt:
      'Deferred Image→GLB orchestration. Do not claim a live model binding until execute ships. Prefer dedicated 3D generator workers for real mesh output.',
    search_tags: [
      'image-to-glb',
      'deferred',
      'stub',
      'unbound',
      'planning:glb-orchestration-deferred',
    ],
    specialties: ['圖→GLB 編排（未實作）', '非 local_tool'],
  },
};

// --- 1) Remove duplicate specialty workers ---
const before = catalog.workers.length;
const removed = catalog.workers.filter((w) => REMOVE_WORKER_IDS.has(w.id)).map((w) => w.id);
catalog.workers = catalog.workers.filter((w) => !REMOVE_WORKER_IDS.has(w.id));

// --- 2) Fix glb_maker: was wrongly bound to DeepSeek ---
const glb = catalog.workers.find((w) => w.id === 'glb_maker.mid.stub');
if (glb) {
  glb.model_route = null;
  glb.logical_model_id = null;
  glb.runware_model_id = null;
  glb.bindings = [];
  glb.rate_card_ids = ['deferred.unbound'];
  glb.model_display_name = '未綁定（Image→GLB deferred）';
  glb.executable = false;
  glb.status = 'draft';
  glb.deferred = true;
  glb.notes =
    'Deferred Image→GLB orchestration. No logical model binding (was incorrectly pointing at DeepSeek). Use Tripo/Hunyuan workers for live 3D.';
  glb.pricing_class = 'deferred_unbound';
}

// Deferred unbound route — do NOT use tool.* prefix (validate treats tool.* as local_tool)
if (!catalog.rate_cards['deferred.unbound']) {
  catalog.rate_cards['deferred.unbound'] = {
    unit: 'any',
    credits_per_unit_block: 0,
    unit_block_size: 1,
    markup_baked_in: true,
    basis: 'deferred_unbound',
    provisional: true,
    note: 'Placeholder 0 Credits for deferred unbound workers (not executable).',
  };
}
catalog.model_routes['deferred.glb_maker'] = {
  kind: 'deferred',
  deferred: true,
  logical_model_id: null,
  display_name: 'Image→GLB maker (deferred)',
  display_name_zh: 'Image→GLB 製作（未實作）',
  bindings: [],
  rate_card_ids: ['deferred.unbound'],
  abilities: { unbound: true, local: false },
  note: 'Placeholder route for glb_maker.mid.stub — execute not started.',
};
delete catalog.model_routes['tool.glb_maker_deferred'];
if (glb) {
  glb.model_route = 'deferred.glb_maker';
  glb.rate_card_ids = ['deferred.unbound'];
}

// --- 3) Align credits to ADR-0008 2× ---
function setUnitCard(id, usd, extra = {}) {
  const card = catalog.rate_cards[id];
  if (!card) {
    console.warn('missing rate card', id);
    return;
  }
  const credits = creditsPerUnitFromUsd(usd);
  card.credits_per_unit_block = credits;
  card.cost_basis_usd_per_unit = usd;
  card.basis = 'max_provider_cost_x2';
  card.markup_baked_in = true;
  card.formula = FORMULA_UNIT;
  delete card.markup_multiplier;
  Object.assign(card, extra);
  return credits;
}

const creditFixes = {};
creditFixes['speech.stt.grok.per_minute'] = setUnitCard(
  'speech.stt.grok.per_minute',
  0.1 / 60,
  {
    provisional: false,
    note: `Grok STT 1.0 $0.10/hour → ${creditsPerUnitFromUsd(0.1 / 60)} Credits／minute (ADR-0008 2×). Was product packaging 1 Credit／min.`,
  },
);
creditFixes['music.junior.lyria-clip.per_second'] = setUnitCard(
  'music.junior.lyria-clip.per_second',
  0.05 / 3,
  {
    provisional: true,
    note: `Lyria 3 Clip ~$0.05/3s → ${creditsPerUnitFromUsd(0.05 / 3)} Credits／second (ADR-0008 2×; provisional). Was product packaging 2 Credits／s.`,
  },
);
creditFixes['music.senior.lyria-pro.per_second'] = setUnitCard(
  'music.senior.lyria-pro.per_second',
  0.04 / 30,
  {
    provisional: true,
    note: `Lyria 3 Pro commercial clip context $0.04/30s → ${creditsPerUnitFromUsd(0.04 / 30)} Credits／second (ADR-0008 2×; provisional). Was product packaging 4 Credits／s.`,
  },
);
creditFixes['video.focus.p-video-animate.720p.per_second'] = setUnitCard(
  'video.focus.p-video-animate.720p.per_second',
  0.03,
  {
    resolution: '720p',
    provisional: false,
    note: `P-Video-Animate 720p $0.03/s → ${creditsPerUnitFromUsd(0.03)} Credits／second (ADR-0008 2×). Was product packaging 0.1.`,
  },
);
creditFixes['video.focus.p-video-animate.1080p.per_second'] = setUnitCard(
  'video.focus.p-video-animate.1080p.per_second',
  0.06,
  {
    resolution: '1080p',
    provisional: false,
    note: `P-Video-Animate 1080p $0.06/s → ${creditsPerUnitFromUsd(0.06)} Credits／second (ADR-0008 2×). Was product packaging 0.2.`,
  },
);
creditFixes['video.focus.p-video-avatar.720p.per_second'] = setUnitCard(
  'video.focus.p-video-avatar.720p.per_second',
  0.025,
  {
    resolution: '720p',
    provisional: false,
    note: `P-Video-Avatar 720p $0.025/s → ${creditsPerUnitFromUsd(0.025)} Credits／second (ADR-0008 2×). Was product packaging 0.08.`,
  },
);
creditFixes['video.focus.p-video-avatar.1080p.per_second'] = setUnitCard(
  'video.focus.p-video-avatar.1080p.per_second',
  0.045,
  {
    resolution: '1080p',
    provisional: false,
    note: `P-Video-Avatar 1080p $0.045/s → ${creditsPerUnitFromUsd(0.045)} Credits／second (ADR-0008 2×). Was product packaging 0.16.`,
  },
);
creditFixes['video.senior.heygen-avatar-5.per_second'] = setUnitCard(
  'video.senior.heygen-avatar-5.per_second',
  0.1,
  {
    provisional: false,
    note: `HeyGen Avatar V $0.10/s → ${creditsPerUnitFromUsd(0.1)} Credits／second (ADR-0008 2×). Was explicit 3× exception 25000.`,
  },
);

// --- 4) Apply planner copy ---
let copyUpdated = 0;
for (const w of catalog.workers) {
  const copy = PLANNER_COPY[w.id];
  if (!copy) continue;
  w.description = copy.description;
  w.base_prompt = copy.base_prompt;
  w.search_tags = copy.search_tags;
  w.specialties = copy.specialties;
  w.specialty_tags = copy.specialties;
  copyUpdated += 1;
}

// Strip price dumps from any remaining descriptions that still end with model+price only patterns
for (const w of catalog.workers) {
  if (!w.description) continue;
  // Remove trailing "（Model Name）" noise if description already has planning copy — keep as-is.
  // Ensure no description is only "role: ...（Model）"
  if (
    PLANNER_COPY[w.id] &&
    /計費\s*[\d.]+/.test(w.description) &&
    !w.description.includes('選用時機')
  ) {
    // already replaced
  }
}

// --- 5) Remap prototype crews ---
for (const crew of catalog.crews || []) {
  for (const step of crew.steps || []) {
    const id = step.worker_id;
    if (id && CREW_WORKER_REMAP[id]) {
      step.worker_id = CREW_WORKER_REMAP[id];
      step.remapped_from = id;
      step.remap_note = '2026-07-29 dedupe specialty workers → canonical';
    }
  }
}

// --- 6) Migration map ---
if (!catalog.worker_id_migration) catalog.worker_id_migration = { map: {} };
catalog.worker_id_migration.map = {
  ...catalog.worker_id_migration.map,
  ...MIGRATION_REMAP,
};
catalog.worker_id_migration.note =
  'Consumer normalized tables may still use legacy ids until follow-up migration. ' +
  '2026-07-29: specialty packaging workers sharing a logical model were removed; map points to canonical keepers. ' +
  'Local tools: document_assembler / image_converter / video_processor.';

// --- 7) Identity rule clarification ---
catalog.identity_rules = {
  ...catalog.identity_rules,
  worker_uniqueness: 'one_canonical_worker_per_logical_model',
  allow_same_model_exceptions: [
    'quality_inspector.junior.deepseek-v4-flash',
    'researcher.junior.deepseek-v4-flash',
  ],
  allow_same_model_exceptions_note:
    'DeepSeek may appear twice: QA (v0 roster) vs Research Jr (Lane B) — distinct product roles/prompts, not specialty packaging clones.',
  specialty_packaging_clones: 'removed',
};

// --- 8) Version bump ---
const NEW_VERSION = '2026-07-29-workers-list-fix-v1';
catalog.catalog_version = NEW_VERSION;
catalog.provider_note =
  '2026-07-29-workers-list-fix-v1: Deduped specialty model clones; AI-planner descriptions; ' +
  'aligned Grok STT / Lyria / P-Video / HeyGen credits to ADR-0008 2×; glb_maker unbound from DeepSeek.';

if (catalog.pricing_research) {
  catalog.pricing_research.fetched_at = '2026-07-29';
  catalog.pricing_research.dedupe_note =
    'Removed specialty packaging workers that reused DeepSeek / Gemini Flash Lite / Gemini 3.1 Pro / Seedream Lite. ' +
    'Kept v0 roster + Research Jr/Sr + unique modality workers.';
  catalog.pricing_research.credit_fixes_v1 = creditFixes;
  catalog.pricing_research.formula.conflict_resolution =
    'Prefer ADR-0008 2× + $12/1M Credits. Product packaging / 3× exceptions removed for Grok STT, Lyria, P-Video, HeyGen (2026-07-29-workers-list-fix-v1).';
}

writeFileSync(catalogPath, `${JSON.stringify(catalog, null, 2)}\n`);

console.log(
  JSON.stringify(
    {
      catalog_version: NEW_VERSION,
      workers_before: before,
      workers_after: catalog.workers.length,
      removed_count: removed.length,
      removed,
      copy_updated: copyUpdated,
      credit_fixes: creditFixes,
      same_model_remaining: (() => {
        const byLm = new Map();
        for (const w of catalog.workers) {
          const k = w.logical_model_id || '(none)';
          if (!byLm.has(k)) byLm.set(k, []);
          byLm.get(k).push(w.id);
        }
        return [...byLm.entries()]
          .filter(([k, v]) => k !== '(none)' && v.length > 1)
          .map(([k, v]) => ({ logical_model_id: k, workers: v }));
      })(),
    },
    null,
    2,
  ),
);
