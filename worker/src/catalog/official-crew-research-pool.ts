/**
 * Official Crew research pool (10) — readiness + publish gate.
 * Markets may only list crews that pass the full launch standard AND are executable.
 * Research stubs MUST remain executable:false until gate PASS.
 */

import {
  OFFICIAL_IDEA_TO_VIDEO_CREW_ID,
  OFFICIAL_PROPOSAL_CREW_ID,
  OFFICIAL_SNOW_CREW_ID,
} from './official-crew-contract';

export type LaunchVerdict = 'PASS' | 'CONDITIONAL' | 'FAIL-to-publish';

export type ResearchBatch = 1 | 2 | 3 | 'mvp';

export type OfficialCrewResearchEntry = {
  rank: number;
  id: string;
  product_name: {
    en: string;
    'zh-TW': string;
    'zh-CN': string;
  };
  target_user: string;
  outcome: string;
  inputs: string[];
  outputs: string[];
  worker_steps: string[];
  artifact_mimes: string[];
  /** Credits ceiling when Quote path is known; null = 未核定 */
  quote_ceiling_credits: number | null;
  quote_ceiling_note: string;
  safety_ip: string[];
  sample_provenance: string;
  mock_or_live: 'mock' | 'live' | 'none' | 'live_failed';
  batch: ResearchBatch;
  /** All step workers runtime_ready (excluding deferred mux tools honestly documented). */
  runtime_ready: boolean;
  /** Catalog executable flag must match gate — never true unless publishable. */
  executable_allowed: boolean;
  verdict: LaunchVerdict;
  blockers: string[];
  rollback: 'set executable:false via Catalog draft→publish';
};

/** Ordered research pool (product ranking). */
export const OFFICIAL_CREW_RESEARCH_POOL: OfficialCrewResearchEntry[] = [
  {
    rank: 1,
    id: OFFICIAL_PROPOSAL_CREW_ID,
    product_name: {
      en: 'Editable Business Proposal Studio',
      'zh-TW': '可編輯商業提案工作室',
      'zh-CN': '可编辑商业提案工作室',
    },
    target_user: 'Consultants / founders needing client-editable proposals',
    outcome: 'Editable DOCX (OOXML) primary; PDF reference not yet emitted',
    inputs: ['text brief', 'optional .md'],
    outputs: ['proposal.docx'],
    worker_steps: [
      'writer.mid.gemini-3.5-flash-lite',
      'graphic_designer.junior.seedream-5.0-lite',
      'document_assembler.utility.local',
    ],
    artifact_mimes: [
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ],
    quote_ceiling_credits: 32510,
    quote_ceiling_note: 'computePdfQuote max_reserved; live sample ~USD 0.00013',
    safety_ip: ['user-owned brief', 'no biometric', 'avoid trademark/celebrity art'],
    sample_provenance: 'design/official-crews/structured-pdf-studio/sample.docx',
    mock_or_live: 'live',
    batch: 'mvp',
    runtime_ready: true,
    executable_allowed: true,
    verdict: 'CONDITIONAL',
    blockers: [
      'No native OOXML tables (w:tbl)',
      'PDF reference not emitted by Task path',
      'Cross-app Word/LO/GDocs smoke not run',
    ],
    rollback: 'set executable:false via Catalog draft→publish',
  },
  {
    rank: 2,
    id: OFFICIAL_SNOW_CREW_ID,
    product_name: {
      en: 'Snow Scene Short',
      'zh-TW': '雪景短片',
      'zh-CN': '雪景短片',
    },
    target_user: 'Personal creators wanting a winter atmosphere short from one photo',
    outcome: '~5s 480p MP4 snow atmosphere with BGM when video_processor bound; no face-lock guarantee',
    inputs: ['reference photo JPG/PNG/WebP', 'platform BGM asset'],
    outputs: ['snow.mp4'],
    worker_steps: ['animator.mid.seedance-2.0-fast (vision→end-scene→I2V; mux via video_processor)'],
    artifact_mimes: ['video/mp4'],
    quote_ceiling_credits: 64639,
    quote_ceiling_note:
      'computeSnowQuote max_reserved ≈ USD 0.78 platform map; live sample cost ≈ USD 0.36',
    safety_ip: [
      'no face-lock claim',
      'user likeness consent',
      'prefer rights-clear landscape / abstract winter sources',
      'no paid safety retry on moderation fail',
    ],
    sample_provenance:
      'design/official-crews/snow-scene-short/manifest.json (aurora infra-fixed PASS + blind 4.8)',
    mock_or_live: 'live',
    batch: 'mvp',
    runtime_ready: true,
    executable_allowed: true,
    verdict: 'PASS',
    blockers: [
      'Prefer landscape/no-people sources — likeness photos may hit provider moderation',
      'If video_processor unbound, mux_deferred silent MP4 — UI must disclose',
    ],
    rollback: 'set executable:false via Catalog draft→publish',
  },
  {
    rank: 3,
    id: OFFICIAL_IDEA_TO_VIDEO_CREW_ID,
    product_name: {
      en: 'Idea-to-Video 5s Concept',
      'zh-TW': '靈感概念短片',
      'zh-CN': '灵感概念短片',
    },
    target_user: 'Creators validating a concept as a short I2V clip',
    outcome: 'Brief + shot plan + style frame + ~5s I2V MP4 (not pure T2V)',
    inputs: ['text idea'],
    outputs: ['creative-brief.md', 'shot-plan.md', 'style-frame.png', 'concept.mp4'],
    worker_steps: [
      'researcher.junior.deepseek-v4-flash',
      'writer.mid.gemini-3.5-flash-lite',
      'graphic_designer.junior.seedream-5.0-lite',
      'animator.mid.seedance-2.0-fast',
    ],
    artifact_mimes: ['text/markdown', 'image/png', 'video/mp4'],
    quote_ceiling_credits: 69000,
    quote_ceiling_note: 'computeIdeaToVideoQuote max_reserved; live sample ~USD 0.339',
    safety_ip: ['prefer fictional subjects', 'same likeness policy as snow', 'no face-lock'],
    sample_provenance: 'design/official-crews/idea-to-video-concept/concept.mp4',
    mock_or_live: 'live',
    batch: 'mvp',
    runtime_ready: true,
    executable_allowed: true,
    verdict: 'CONDITIONAL',
    blockers: [
      'Silent sample only until video_processor ready',
      'Single-shot concept only — not multi-shot/narration/long-form',
    ],
    rollback: 'set executable:false via Catalog draft→publish',
  },
  {
    rank: 4,
    id: 'official.structured-illustrated-pdf',
    product_name: {
      en: 'Structured Illustrated PDF Studio',
      'zh-TW': '結構化插圖 PDF 工作室',
      'zh-CN': '结构化插图 PDF 工作室',
    },
    target_user: 'Creators needing shareable finalized PDF (not editable source)',
    outcome: 'Illustrated PDF finalize (complement to DOCX-primary #1)',
    inputs: ['text / .md'],
    outputs: ['output.pdf'],
    worker_steps: [
      'writer.mid.*',
      'graphic_designer.junior.*',
      'document_assembler (pdf)',
    ],
    artifact_mimes: ['application/pdf'],
    quote_ceiling_credits: 8510,
    quote_ceiling_note:
      'computeIllustratedPdfQuote → 8510 Credits ≈ USD 0.1021; hard_cap 0.20; live PASS 2026-08-02 (post wrap-fix + courtyard); provider USD 0.0701; blind avg 4.8',
    safety_ip: ['user-owned brief', 'no biometric', 'PDF finalize not editable source'],
    sample_provenance: 'design/official-crews/structured-illustrated-pdf/manifest.json',
    mock_or_live: 'live',
    batch: 1,
    runtime_ready: true,
    executable_allowed: true,
    verdict: 'CONDITIONAL',
    blockers: [],
    rollback: 'set executable:false via Catalog draft→publish',
  },
  {
    rank: 5,
    id: 'official.social-post-pack',
    product_name: {
      en: 'Social Post Pack',
      'zh-TW': '社群貼文包',
      'zh-CN': '社群贴文包',
    },
    target_user: 'Personal brands / small shops',
    outcome: 'Caption set + matching image_set',
    inputs: ['product/brand brief'],
    outputs: ['captions.md', 'post-*.png'],
    worker_steps: ['writer.mid.*', 'graphic_designer.junior.*', 'optional image_converter'],
    artifact_mimes: ['text/markdown', 'image/png'],
    quote_ceiling_credits: 12_500,
    quote_ceiling_note:
      'computeSocialPostQuote → 12500 Credits ≈ USD 0.15; hard_cap_usd=0.25; live sample PASS 2026-08-02',
    safety_ip: ['trademark/celebrity meme risk — fictional brand briefs only'],
    sample_provenance: 'design/official-crews/social-post-pack/manifest.json',
    mock_or_live: 'live',
    batch: 1,
    runtime_ready: true,
    executable_allowed: true,
    verdict: 'CONDITIONAL',
    blockers: [
      'Not an auto-poster/scheduler',
      'Provider may return JPEG — sample packaging converts to PNG; pipeline requests outputFormat=PNG',
    ],
    rollback: 'set executable:false via Catalog draft→publish',
  },
  {
    rank: 6,
    id: 'official.photo-restyle-size-pack',
    product_name: {
      en: 'Photo Restyle → Size Pack',
      'zh-TW': '照片重風格 → 多尺寸包',
      'zh-CN': '照片重风格 → 多尺寸包',
    },
    target_user: 'Creators needing stylized stills in multiple crops',
    outcome: 'I2I restyle then fit/crop PNG set',
    inputs: ['source photo', 'style brief'],
    outputs: ['restyle.png', 'size-*.png'],
    worker_steps: ['image_editor.mid.riverflow', 'image_converter'],
    artifact_mimes: ['image/png'],
    quote_ceiling_credits: 3339,
    quote_ceiling_note:
      'computePhotoRestyleQuote → 3339 Credits ≈ USD 0.0401 (1× image.mid + 3× convert); hard_cap_usd=0.15',
    safety_ip: ['likeness — no face-lock', 'style IP — generic aesthetics only', 'source photo rights required'],
    sample_provenance: 'design/official-crews/photo-restyle-size-pack/manifest.json',
    mock_or_live: 'live',
    batch: 1,
    runtime_ready: true,
    executable_allowed: true,
    verdict: 'CONDITIONAL',
    blockers: [
      'No face-lock / identity guarantee',
      'Size pack = cover crop after letterbox trim (local); not stretch',
    ],
    rollback: 'set executable:false via Catalog draft→publish',
  },
  {
    rank: 7,
    id: 'official.mobile-wallpaper-outpaint',
    product_name: {
      en: 'Mobile Wallpaper + Outpaint Set',
      'zh-TW': '手機壁紙 + 外擴組',
      'zh-CN': '手机壁纸 + 外扩组',
    },
    target_user: 'Creators wanting vertical wallpapers',
    outcome: 'Theme wallpaper + outpaint to phone aspect',
    inputs: ['theme brief or seed image'],
    outputs: ['wallpaper.png', 'outpaint.png'],
    worker_steps: ['graphic_designer.junior.*', 'image_extender', 'optional image_converter'],
    artifact_mimes: ['image/png'],
    quote_ceiling_credits: 37337,
    quote_ceiling_note:
      'computeWallpaperOutpaintQuote → 37337 Credits ≈ USD 0.448; hard_cap 0.55 ≥ est. Live PASS 2026-08-02 (2048→local 1024→FLUX); provider USD 0.092; blind avg/min 5',
    safety_ip: ['fictional themes', 'no celebrity/brand', 'outpaint ≠ stretch'],
    sample_provenance: 'design/official-crews/mobile-wallpaper-outpaint/manifest.json',
    mock_or_live: 'live',
    batch: 2,
    runtime_ready: true,
    executable_allowed: true,
    verdict: 'CONDITIONAL',
    blockers: [],
    rollback: 'set executable:false via Catalog draft→publish',
  },
  {
    rank: 8,
    id: 'official.qa-polished-brief-pack',
    product_name: {
      en: 'QA-Polished Brief Pack',
      'zh-TW': '品管潤稿 Brief 包',
      'zh-CN': '品管润稿 Brief 包',
    },
    target_user: 'Writers needing QI checklist + polished brief doc',
    outcome: 'Brief → QI checklist → DOCX/PDF pack',
    inputs: ['draft brief'],
    outputs: ['qa-checklist.md', 'brief.docx'],
    worker_steps: ['writer.mid.*', 'quality_inspector', 'document_assembler'],
    artifact_mimes: [
      'text/markdown',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ],
    quote_ceiling_credits: 810,
    quote_ceiling_note:
      'computeQaBriefQuote → 810 Credits ≈ USD 0.0097; hard_cap_usd=0.05; live PASS 2026-08-02 provider USD 0.000236',
    safety_ip: ['user-owned text', 'no live web-search claim', 'facts vs assumptions'],
    sample_provenance: 'design/official-crews/qa-polished-brief-pack/manifest.json',
    mock_or_live: 'live',
    batch: 2,
    runtime_ready: true,
    executable_allowed: true,
    verdict: 'CONDITIONAL',
    blockers: [
      'QI is review-only — does not auto-apply fixes into a second rewrite pass',
      'Emergency rollback: Catalog executable:false',
    ],
    rollback: 'set executable:false via Catalog draft→publish',
  },
  {
    rank: 9,
    id: 'official.brand-visual-draft',
    product_name: {
      en: 'Brand Visual Draft',
      'zh-TW': '品牌視覺草稿',
      'zh-CN': '品牌视觉草稿',
    },
    target_user: 'Early-stage brands exploring visual directions',
    outcome: 'Draft visual set (not a full VI system)',
    inputs: ['brand keywords'],
    outputs: ['brand-direction.md', 'key-visual.png', 'size-*.png'],
    worker_steps: ['writer.mid.*', 'graphic_designer.junior.*', 'image_converter'],
    artifact_mimes: ['text/markdown', 'image/png'],
    quote_ceiling_credits: 4506,
    quote_ceiling_note:
      'computeBrandVisualQuote → 4506 Credits ≈ USD 0.0541; hard_cap_usd=0.12; live PASS 2026-08-02 provider USD 0.0351',
    safety_ip: [
      'must not claim full brand system / trademark clearance / legal approval',
      'draft/concept honesty required in tri-locale copy',
    ],
    sample_provenance: 'design/official-crews/brand-visual-draft/manifest.json',
    mock_or_live: 'live',
    batch: 2,
    runtime_ready: true,
    executable_allowed: true,
    verdict: 'CONDITIONAL',
    blockers: [
      'Draft/concept only — not a finished VI system',
      'Emergency rollback: Catalog executable:false',
    ],
    rollback: 'set executable:false via Catalog draft→publish',
  },
  {
    rank: 10,
    id: 'official.research-brief',
    product_name: {
      en: 'Honest Knowledge Brief',
      'zh-TW': '誠實知識簡報',
      'zh-CN': '诚实知识简报',
    },
    target_user: 'Creators needing structured knowledge briefs without claiming live search',
    outcome: 'Structured knowledge brief (model synthesis — NOT live web search)',
    inputs: ['topic + user notes / materials'],
    outputs: ['source-assumption-ledger.md', 'brief.md'],
    worker_steps: ['researcher.junior.*', 'writer.mid.*'],
    artifact_mimes: ['text/markdown'],
    quote_ceiling_credits: 1000,
    quote_ceiling_note:
      'computeKnowledgeBriefQuote → 1000 Credits ≈ USD 0.012; hard_cap_usd=0.05; live PASS 2026-08-02 post honesty banner',
    safety_ip: [
      'MUST disclose non-live-search',
      'no hallucinated citations as verified sources',
      'citations only to user-provided input snippets',
    ],
    sample_provenance: 'design/official-crews/honest-knowledge-brief/manifest.json',
    mock_or_live: 'live',
    batch: 3,
    runtime_ready: true,
    executable_allowed: true,
    verdict: 'PASS',
    blockers: [
      'NOT live web search — Markets copy must forbid live/cited research claims',
      'Emergency rollback: Catalog executable:false',
    ],
    rollback: 'set executable:false via Catalog draft→publish',
  },
];

export const LAUNCH_STANDARD_STEPS = [
  'contract',
  'runtime_readiness',
  'quote_ceiling',
  'mock_e2e',
  'sample_provenance',
  'automated_quality_gate',
  'human_quality_gate',
  'catalog_publish',
  'emergency_rollback',
] as const;

export type LaunchStandardStep = (typeof LAUNCH_STANDARD_STEPS)[number];

/** Gate: only PASS or CONDITIONAL with executable_allowed may be Markets-executable. */
export function assertResearchPoolPublishRules(
  pool: OfficialCrewResearchEntry[],
  catalogExecutableIds: string[],
): void {
  if (pool.length !== 10) {
    throw new Error(`Research pool must have 10 entries, got ${pool.length}`);
  }
  for (const entry of pool) {
    if (entry.verdict === 'FAIL-to-publish' && entry.executable_allowed) {
      throw new Error(`${entry.id}: FAIL-to-publish cannot be executable_allowed`);
    }
    if (!entry.executable_allowed && catalogExecutableIds.includes(entry.id)) {
      throw new Error(`${entry.id}: catalog executable but research pool forbids publish`);
    }
    if (entry.executable_allowed && entry.verdict === 'FAIL-to-publish') {
      throw new Error(`${entry.id}: inconsistent verdict/executable_allowed`);
    }
    if (entry.quote_ceiling_credits == null && entry.executable_allowed && entry.rank > 3) {
      throw new Error(`${entry.id}: cannot publish without Quote ceiling`);
    }
  }
}

export function marketsExecutableIdsFromPool(
  pool: OfficialCrewResearchEntry[] = OFFICIAL_CREW_RESEARCH_POOL,
): string[] {
  return pool.filter((e) => e.executable_allowed).map((e) => e.id);
}
