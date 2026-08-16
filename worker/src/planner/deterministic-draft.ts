import {
  localeFromUserText,
  type PlannerContentLocale,
} from './language';
import type { CrewDraftPlan, CrewDraftResult, PlannerWorkerContext } from './types';
import {
  buildAnimatorStepContext,
  buildAssemblerStepContext,
  buildDesignerStepContext,
  buildResearcherStepContext,
  buildWriterStepContext,
} from './step-context';
import type { SessionBrief } from './session-brief';
import { briefIsDocx, emptyBrief, normalizeConfirmedBrief } from './session-brief';

function pickWorker(
  allowlist: PlannerWorkerContext[],
  ...predicates: Array<(w: PlannerWorkerContext) => boolean>
): PlannerWorkerContext | undefined {
  for (const pred of predicates) {
    const hits = allowlist.filter(pred);
    const picked = pickPreferredOfficialDefault(hits);
    if (picked) return picked;
  }
  return undefined;
}

/**
 * Official / Assistant default ranking for TEXT workers (final-approach preferOfficialDefault).
 * Never silent cross-model swap at execute time — this only ranks allowlisted SKUs at draft time.
 */
export function preferOfficialDefaultRank(w: PlannerWorkerContext): [
  number,
  number,
  number,
  number,
  number,
] {
  const logical = (w.logical_model_id ?? '').toLowerCase();
  const isGlm = logical === 'glm-4.7-flash' ? 0 : 1;
  const asiaSafe = w.asia_safe === true ? 0 : 1;
  const cfP1 = w.workers_ai_priority_1 === true ? 0 : 1;
  const credits =
    typeof w.estimated_credits === 'number' && Number.isFinite(w.estimated_credits)
      ? w.estimated_credits
      : Number.POSITIVE_INFINITY;
  const order =
    typeof w.catalog_index === 'number' ? w.catalog_index : Number.MAX_SAFE_INTEGER;
  return [isGlm, asiaSafe, cfP1, credits, order];
}

/** Avoid auto-picking intern / kimi / glm-5.2 / gemini / gpt-oss-120b unless only option. */
export function isNeverAutoPickTextWorker(w: PlannerWorkerContext): boolean {
  if ((w.tier ?? '').toLowerCase() === 'intern') return true;
  const hay = `${w.logical_model_id ?? ''} ${w.role_title ?? ''}`.toLowerCase();
  return /kimi|glm-5\.2|gemini|gpt-oss-120b/.test(hay);
}

export function pickPreferredOfficialDefault(
  candidates: PlannerWorkerContext[],
): PlannerWorkerContext | undefined {
  if (!candidates.length) return undefined;
  const preferred = candidates.filter((w) => !isNeverAutoPickTextWorker(w));
  const pool = preferred.length > 0 ? preferred : candidates;
  return [...pool].sort((a, b) => {
    const ra = preferOfficialDefaultRank(a);
    const rb = preferOfficialDefaultRank(b);
    for (let i = 0; i < ra.length; i++) {
      if (ra[i]! !== rb[i]!) return ra[i]! - rb[i]!;
    }
    return 0;
  })[0];
}

/**
 * Image/video/assembler picks keep first-match (no glm text ranking).
 */
function pickWorkerFirst(
  allowlist: PlannerWorkerContext[],
  ...predicates: Array<(w: PlannerWorkerContext) => boolean>
): PlannerWorkerContext | undefined {
  for (const pred of predicates) {
    const hit = allowlist.find(pred);
    if (hit) return hit;
  }
  return undefined;
}

function hasTag(w: PlannerWorkerContext, tag: string): boolean {
  return (w.search_tags ?? []).some((t) => t.trim().toLowerCase() === tag.toLowerCase());
}

function isValidationWorker(w: PlannerWorkerContext): boolean {
  if (hasTag(w, 'planning:use-for-validation')) return true;
  if (/quality_inspector|質檢|质检/i.test(w.role_title)) return true;
  if ((w.search_tags ?? []).some((t) => /^(qa|quality-check|json-validate)$/i.test(t))) {
    return true;
  }
  return false;
}

/**
 * Real document assembler only — MUST NOT match writer search tag `pdf-body` via bare `/pdf/`.
 * Prefer io_contract MIME + planning tag over display title.
 */
export function isPdfAssembler(w: PlannerWorkerContext): boolean {
  if ((w.io_contract?.output_mimes ?? []).includes('application/pdf')) return true;
  if ((w.output_modalities ?? []).includes('document')) return true;
  if (hasTag(w, 'planning:use-for-document-packaging')) return true;
  if (hasTag(w, 'assemble')) return true;
  if (/assembl|組裝|组装/i.test(w.role_title)) return true;
  return false;
}

/**
 * Creative text author — capability tags first; never quality inspector / validation.
 */
export function isTextAuthor(w: PlannerWorkerContext): boolean {
  if (isValidationWorker(w)) return false;
  if (isPdfAssembler(w)) return false;
  if (hasTag(w, 'planning:use-for-drafting')) return true;
  if (hasTag(w, 'planning:use-for-research') || hasTag(w, 'research')) return true;
  if ((w.search_tags ?? []).some((t) => /^(writing|longform|pdf-body)$/i.test(t))) return true;
  // Role title fallback — exclude 質檢／QA even if titled 文員.
  if (/質檢|质检|inspector|qa\b/i.test(w.role_title)) return false;
  return /writer|作家|文案|撰稿|research|研究/i.test(w.role_title);
}

function isVideoWorker(w: PlannerWorkerContext): boolean {
  if ((w.io_contract?.output_mimes ?? []).includes('video/mp4')) return true;
  return (
    (w.output_modalities ?? []).includes('video') ||
    /animat|動畫|动画|video/i.test(w.role_title) ||
    (w.search_tags ?? []).some((t) => /i2v|photo-to-video|short-clip/i.test(t))
  );
}

/** A from-scratch generative image worker, never converter/outpaint/editor utilities. */
export function isGenerativeImageDesigner(w: PlannerWorkerContext): boolean {
  const outs = w.output_modalities ?? [];
  if (outs.includes('video') || outs.includes('document')) return false;
  if (!outs.includes('image') && !(w.io_contract?.output_mimes ?? []).some((m) => m.startsWith('image/'))) {
    return false;
  }
  // Prefer explicit editor identity over shared "i2i" marketing tags on T2I designers.
  if (isImageEditorWorker(w)) return false;
  const tags = w.search_tags ?? [];
  if (
    /converter|extender|outpaint|轉檔|转档|延伸|resize|crop/i.test(w.role_title) ||
    tags.some((t) =>
      /image-convert|outpaint|image-extend|size-fix|planning:use-for-image-convert|planning:use-for-outpaint/i.test(
        t,
      ),
    )
  ) {
    return false;
  }
  const acceptsText =
    (w.input_modalities ?? []).includes('text') ||
    (w.io_contract?.input_mimes ?? []).some((m) => m.startsWith('text/'));
  const generativeSignal =
    /design|設計師|设计师|graphic|illustrat|繪圖|绘图/i.test(w.role_title) ||
    tags.some((t) => /^(t2i|illustration|still-art|fast-image)$/i.test(t));
  return acceptsText && generativeSignal;
}

/** Instructional image editor (I2I) — distinct from generative T2I designers. */
export function isImageEditorWorker(w: PlannerWorkerContext): boolean {
  // Prefer worker id / planning tag — role_title alone is often "中級設計師".
  if (typeof (w as { worker_ref?: string }).worker_ref === 'string') {
    // opaque refs are hashed — rely on tags / titles below.
  }
  if (hasTag(w, 'planning:use-for-image-edits')) return true;
  if ((w.search_tags ?? []).some((t) => /^image-edit$/i.test(t))) return true;
  if (/修圖師|修图师|image editor/i.test(w.role_title)) return true;
  if (/image_editor/i.test(w.role_title)) return true;
  // Catalog display specialty path: image-edit tag without being a still-art planner.
  const tags = w.search_tags ?? [];
  const hasEdit = tags.some((t) => /^image-edit$/i.test(t) || /^planning:use-for-image-edits$/i.test(t));
  const hasStillArt = tags.some((t) =>
    /^(t2i|illustration|still-art|fast-image|planning:use-for-still-art)$/i.test(t),
  );
  return hasEdit && !hasStillArt;
}

/** Prefer drafting/research tags; never validation/QA for the author slot. */
export function pickTextAuthor(allowlist: PlannerWorkerContext[]): PlannerWorkerContext | undefined {
  return pickWorker(
    allowlist,
    (w) => hasTag(w, 'planning:use-for-drafting') && !isValidationWorker(w),
    (w) =>
      !isValidationWorker(w) &&
      (w.search_tags ?? []).some((t) => /^(writing|longform|pdf-body)$/i.test(t)),
    (w) =>
      !isValidationWorker(w) &&
      (hasTag(w, 'research') || /research|研究/i.test(w.role_title)),
    (w) => isTextAuthor(w),
  );
}

/** Researcher for evidence-gathering slot (before writer when goals.research). */
export function pickResearcher(allowlist: PlannerWorkerContext[]): PlannerWorkerContext | undefined {
  return pickWorker(
    allowlist,
    (w) =>
      !isValidationWorker(w) &&
      (hasTag(w, 'planning:use-for-research') || hasTag(w, 'research')),
    (w) => !isValidationWorker(w) && /research|研究/i.test(w.role_title),
  );
}

/** Quality inspector / validation slot — preferOfficialDefault ranking. */
export function pickQualityInspector(
  allowlist: PlannerWorkerContext[],
): PlannerWorkerContext | undefined {
  return pickWorker(allowlist, isValidationWorker);
}

function titleFor(
  locale: PlannerContentLocale,
  kind: 'pdf' | 'docx' | 'xlsx' | 'pptx' | 'video' | 'image' | 'i2i' | 'convert' | 'text',
): string {
  if (locale === 'zh-CN') {
    if (kind === 'docx') return '文档 DOCX Crew';
    if (kind === 'xlsx') return '文档 XLSX Crew';
    if (kind === 'pptx') return '文档 PPTX Crew';
    if (kind === 'pdf') return '文档 PDF Crew';
    if (kind === 'text') return '文字 Crew';
    if (kind === 'image') return '文生图 Crew';
    if (kind === 'i2i') return '风格转换 Crew';
    if (kind === 'convert') return '图片转档 Crew';
    return '图片转视频 Crew';
  }
  if (locale === 'zh-TW') {
    if (kind === 'docx') return '文件 DOCX Crew';
    if (kind === 'xlsx') return '文件 XLSX Crew';
    if (kind === 'pptx') return '文件 PPTX Crew';
    if (kind === 'pdf') return '文件 PDF Crew';
    if (kind === 'text') return '文字 Crew';
    if (kind === 'image') return '文生圖 Crew';
    if (kind === 'i2i') return '風格轉換 Crew';
    if (kind === 'convert') return '圖片轉檔 Crew';
    return '圖片轉影片 Crew';
  }
  if (kind === 'docx') return 'Document DOCX crew';
  if (kind === 'xlsx') return 'Document XLSX crew';
  if (kind === 'pptx') return 'Document PPTX crew';
  if (kind === 'pdf') return 'Document PDF crew';
  if (kind === 'text') return 'Writing crew';
  if (kind === 'image') return 'Text-to-image crew';
  if (kind === 'i2i') return 'Image style-edit crew';
  if (kind === 'convert') return 'Image convert crew';
  return 'Image-to-video crew';
}

/** Options shared by deterministic PDF / I2V / T2I skeleton builders. */
export type DeterministicDraftOptions = {
  /** When true, illustrated PDF requires a healthy designer — never silently drop. */
  includeIllustrations?: boolean;
  /** Optional confirmed brief for role-specific prompts. */
  brief?: SessionBrief | null;
  /** Assembler output — pdf/docx/xlsx/pptx (all runtime_ready via local OOXML/PDF). */
  outputFormat?: 'pdf' | 'docx' | 'xlsx' | 'pptx';
};

/** @deprecated Prefer DeterministicDraftOptions */
export type PdfCrewDraftOptions = DeterministicDraftOptions;

function briefFromSummary(
  requirementSummary: string,
  options: DeterministicDraftOptions,
): SessionBrief {
  if (options.brief) return normalizeConfirmedBrief(options.brief);
  const topic = requirementSummary
    .match(/(?:Topic|主題|主题|Content\/topic)\s*[:：]\s*(.+)/i)?.[1]
    ?.trim();
  const style = requirementSummary
    .match(/(?:Style(?:\/media)?|風格|风格)\s*[:：]\s*(.+)/i)?.[1]
    ?.trim();
  const scale = requirementSummary.match(/(?:Scale|篇幅|Length)\s*[:：]\s*(.+)/i)?.[1]?.trim();
  const deliverable =
    requirementSummary.match(/(?:Output|Deliverable)\s*[:：]\s*(.+)/i)?.[1]?.trim() || null;
  return normalizeConfirmedBrief({
    ...emptyBrief(),
    deliverable,
    content_topic: topic ?? requirementSummary.slice(0, 200),
    style_media: style ?? (options.includeIllustrations ? 'illustrated' : 'text-first'),
    scale: scale ?? null,
    confirmed: true,
  });
}

export type PdfCrewPlanResult =
  | { ok: true; plan: CrewDraftPlan }
  | { ok: false; kind: 'capability_gap'; message: string; questions?: string[] };

/**
 * Deterministic text→PDF result. Illustrated without designer → capability_gap
 * (never silently degrade to text-only PDF).
 */
export function buildDeterministicPdfCrewPlanResult(
  requirementSummary: string,
  allowlist: PlannerWorkerContext[],
  options: DeterministicDraftOptions = {},
): PdfCrewPlanResult {
  const assembler = pickWorkerFirst(allowlist, isPdfAssembler);
  if (!assembler) {
    return {
      ok: false,
      kind: 'capability_gap',
      message: '目前沒有可用的文件組裝員（PDF）。請稍後再試或改輸出 Markdown。',
      questions: ['改成 Markdown 純文字可以嗎？', '稍後再試 PDF？'],
    };
  }

  const includeIllustrations = Boolean(options.includeIllustrations);
  const brief = briefFromSummary(requirementSummary, options);
  const wantsResearch = Boolean(brief.goals.research);
  const outputFormat: 'pdf' | 'docx' | 'xlsx' | 'pptx' =
    options.outputFormat ?? (briefIsDocx(brief) ? 'docx' : 'pdf');

    const designer = includeIllustrations
    ? pickIllustratedDesigner(
        allowlist.filter((w) => w.worker_ref !== assembler.worker_ref),
      )
    : undefined;

  if (includeIllustrations && !designer) {
    return {
      ok: false,
      kind: 'capability_gap',
      message:
        '此需求需要插圖，但目前沒有可用的影像設計師（runtime_ready／健康）。不會改成純文字 PDF。',
      questions: [
        '改成文字為主、無需插圖的 PDF？',
        '稍後再試（等影像 Worker 可用）？',
        '只要 Markdown 正文？',
      ],
    };
  }

  const writer = pickTextAuthor(
    allowlist.filter(
      (w) => w.worker_ref !== assembler.worker_ref && w.worker_ref !== designer?.worker_ref,
    ),
  );
  if (!writer) {
    return {
      ok: false,
      kind: 'capability_gap',
      message: '目前沒有可用的撰寫／文案 Worker。',
    };
  }

  const researcher = wantsResearch
    ? pickResearcher(
        allowlist.filter(
          (w) =>
            w.worker_ref !== writer.worker_ref &&
            w.worker_ref !== assembler.worker_ref &&
            w.worker_ref !== designer?.worker_ref,
        ),
      )
    : undefined;

  if (wantsResearch && !researcher) {
    return {
      ok: false,
      kind: 'capability_gap',
      message: '目前沒有可用的研究員 Worker。研究 PDF 需要研究員→文員→組裝員。',
    };
  }

  const locale = localeFromUserText(requirementSummary);
  const writerCtx = buildWriterStepContext(brief);
  const steps: CrewDraftPlan['steps'] = [];
  let stepIdx = 0;

  if (researcher) {
    stepIdx += 1;
    const researchCtx = buildResearcherStepContext(brief);
    steps.push({
      worker_ref: researcher.worker_ref,
      role_label: researcher.role_title,
      tier: researcher.tier,
      prompt: researchCtx.prompt,
      reads: ['user_input'],
      writes: [`step_${stepIdx}_output`],
      expected_input: 'text',
      expected_output: 'text',
    });
  }

  stepIdx += 1;
  const writerReads = researcher ? [`step_${stepIdx - 1}_output`] : ['user_input'];
  const writerWrite = `step_${stepIdx}_output`;
  steps.push({
    worker_ref: writer.worker_ref,
    role_label: writer.role_title,
    tier: writer.tier,
    prompt: writerCtx.prompt,
    reads: writerReads,
    writes: [writerWrite],
    expected_input: 'text',
    expected_output: 'text',
  });
  const markdownArtifactId = writerWrite;

  if (designer) {
    stepIdx += 1;
    const designerCtx = buildDesignerStepContext(brief);
    const imageWrite = `step_${stepIdx}_output`;
    steps.push({
      worker_ref: designer.worker_ref,
      role_label: designer.role_title,
      tier: designer.tier,
      prompt: designerCtx.prompt,
      // The designer receives the writer's structured Markdown as document
      // context. Runtime condenses it to headings rather than dumping the body.
      reads: [markdownArtifactId],
      writes: [imageWrite],
      expected_input: 'text',
      expected_output: 'image',
    });
    stepIdx += 1;
    const assembleCtx = buildAssemblerStepContext({
      includeIllustrations: true,
      outputFormat,
      markdownArtifactId,
      imageArtifactIds: [imageWrite],
      locale,
    });
    steps.push({
      worker_ref: assembler.worker_ref,
      role_label: assembler.role_title,
      tier: assembler.tier,
      prompt: assembleCtx.prompt,
      reads: assembleCtx.reads,
      writes: [`step_${stepIdx}_output`],
      expected_input: 'text',
      expected_output: outputFormat,
      config: assembleCtx.config,
    });
  } else {
    stepIdx += 1;
    const assembleCtx = buildAssemblerStepContext({
      includeIllustrations: false,
      outputFormat,
      markdownArtifactId,
      locale,
    });
    steps.push({
      worker_ref: assembler.worker_ref,
      role_label: assembler.role_title,
      tier: assembler.tier,
      prompt: assembleCtx.prompt,
      reads: assembleCtx.reads,
      writes: [`step_${stepIdx}_output`],
      expected_input: 'text',
      expected_output: outputFormat,
      config: assembleCtx.config,
    });
  }

  return {
    ok: true,
    plan: {
      title: titleFor(locale, outputFormat),
      description: writerCtx.topic.slice(0, 200),
      steps,
    },
  };
}

/**
 * Deterministic text→PDF crew. For illustrated honesty prefer
 * {@link buildDeterministicPdfCrewPlanResult} (returns capability_gap).
 */
export function buildDeterministicPdfCrewPlan(
  requirementSummary: string,
  allowlist: PlannerWorkerContext[],
  options: DeterministicDraftOptions = {},
): CrewDraftPlan | null {
  const result = buildDeterministicPdfCrewPlanResult(requirementSummary, allowlist, options);
  return result.ok ? result.plan : null;
}

/**
 * Deterministic I2V crew when a video/animator worker is allowlisted.
 */
/**
 * Markdown / compose_text crew — same preferOfficialDefault ranking as PDF
 * (researcher + writer when goals.research; writer only otherwise).
 */
export function buildDeterministicTextCrewPlan(
  requirementSummary: string,
  allowlist: PlannerWorkerContext[],
  options: DeterministicDraftOptions = {},
): CrewDraftPlan | null {
  const brief = briefFromSummary(requirementSummary, options);
  const wantsResearch = Boolean(brief.goals.research);
  const writer = pickTextAuthor(allowlist);
  if (!writer) return null;

  const researcher = wantsResearch
    ? pickResearcher(allowlist.filter((w) => w.worker_ref !== writer.worker_ref))
    : undefined;
  if (wantsResearch && !researcher) return null;

  const locale = localeFromUserText(requirementSummary);
  const writerCtx = buildWriterStepContext(brief);
  const steps: CrewDraftPlan['steps'] = [];
  let stepIdx = 0;

  if (researcher) {
    stepIdx += 1;
    const researchCtx = buildResearcherStepContext(brief);
    steps.push({
      worker_ref: researcher.worker_ref,
      role_label: researcher.role_title,
      tier: researcher.tier,
      prompt: researchCtx.prompt,
      reads: ['user_input'],
      writes: [`step_${stepIdx}_output`],
      expected_input: 'text',
      expected_output: 'text',
    });
  }

  stepIdx += 1;
  steps.push({
    worker_ref: writer.worker_ref,
    role_label: writer.role_title,
    tier: writer.tier,
    prompt: writerCtx.prompt,
    reads: researcher ? [`step_${stepIdx - 1}_output`] : ['user_input'],
    writes: [`step_${stepIdx}_output`],
    expected_input: 'text',
    expected_output: 'text',
  });

  return {
    title: titleFor(locale, 'text'),
    description: (brief.content_topic ?? requirementSummary).slice(0, 200),
    steps,
  };
}

/**
 * Deterministic I2V crew when a video/animator worker is allowlisted.
 */
export function buildDeterministicI2vCrewPlan(
  requirementSummary: string,
  allowlist: PlannerWorkerContext[],
  options: DeterministicDraftOptions = {},
): CrewDraftPlan | null {
  const animator = pickWorkerFirst(allowlist, isVideoWorker);
  if (!animator) return null;

  const locale = localeFromUserText(requirementSummary);
  const brief = briefFromSummary(requirementSummary, options);
  const ctx = buildAnimatorStepContext(brief);

  return {
    title: titleFor(locale, 'video'),
    description: (brief.content_topic ?? requirementSummary).slice(0, 200),
    steps: [
      {
        worker_ref: animator.worker_ref,
        role_label: animator.role_title,
        tier: animator.tier,
        prompt: ctx.prompt,
        reads: ['user_input'],
        writes: ['step_1_output'],
        expected_input: 'image',
        expected_output: 'video',
        config: ctx.config,
      },
    ],
  };
}

/**
 * Deterministic text→image crew when a graphic designer / image worker is allowlisted.
 */
/**
 * 1-step generate_still: prefer Cloudflare-hosted T2I when allowlisted.
 * Seedream stays the fallback if no CF designer is present.
 */
export function pickGenerativeStillDesigner(
  allowlist: PlannerWorkerContext[],
): PlannerWorkerContext | undefined {
  return pickWorker(
    allowlist,
    (w) =>
      isGenerativeImageDesigner(w) &&
      w.workers_ai_priority_1 === true &&
      !hasTag(w, 'planning:use-for-doc-image-sheet'),
    (w) => isGenerativeImageDesigner(w) && !hasTag(w, 'planning:use-for-doc-image-sheet'),
  );
}

/**
 * Illustrated documents prefer the sheet packer (1 billed image → ≤4 crops).
 * Seedream remains fallback when the sheet worker is not allowlisted.
 */
export function pickIllustratedDesigner(
  allowlist: PlannerWorkerContext[],
): PlannerWorkerContext | undefined {
  return pickWorkerFirst(
    allowlist,
    (w) => hasTag(w, 'planning:use-for-doc-image-sheet'),
    (w) => isGenerativeImageDesigner(w) && w.workers_ai_priority_1 !== true,
    isGenerativeImageDesigner,
  );
}

export function buildDeterministicT2iCrewPlan(
  requirementSummary: string,
  allowlist: PlannerWorkerContext[],
  options: DeterministicDraftOptions = {},
): CrewDraftPlan | null {
  const designer = pickGenerativeStillDesigner(allowlist);
  if (!designer) return null;

  const locale = localeFromUserText(requirementSummary);
  const brief = briefFromSummary(requirementSummary, {
    ...options,
    includeIllustrations: true,
  });
  const ctx = buildDesignerStepContext(brief);

  return {
    title: titleFor(locale, 'image'),
    description: (brief.content_topic ?? requirementSummary).slice(0, 200),
    steps: [
      {
        worker_ref: designer.worker_ref,
        role_label: designer.role_title,
        tier: designer.tier,
        prompt: ctx.prompt,
        reads: ['user_input'],
        writes: ['step_1_output'],
        expected_input: 'text',
        expected_output: 'image',
      },
    ],
  };
}

/** Local crop/convert utility — never a generative editor. */
export function isImageConverterWorker(w: PlannerWorkerContext): boolean {
  if (hasTag(w, 'planning:use-for-image-convert')) return true;
  if ((w.search_tags ?? []).some((t) => /^image-convert$/i.test(t))) return true;
  if (/轉檔|转档|image converter|image_converter/i.test(w.role_title)) return true;
  return false;
}

/**
 * Deterministic crop/convert crew (exactly one image_converter).
 */
export function buildDeterministicConvertCrewPlan(
  requirementSummary: string,
  allowlist: PlannerWorkerContext[],
  options: DeterministicDraftOptions = {},
): CrewDraftPlan | null {
  const converter = pickWorkerFirst(allowlist, isImageConverterWorker);
  if (!converter) return null;

  const locale = localeFromUserText(requirementSummary);
  const brief = briefFromSummary(requirementSummary, options);
  const aspect = brief.constraints.aspect?.trim() || '16:9';
  const formatRaw = (brief.constraints.format ?? 'jpeg').toLowerCase();
  const outputFormat = formatRaw === 'jpg' ? 'jpeg' : formatRaw;
  const prompt =
    locale === 'zh-CN'
      ? `将上传图片裁切／转档为 ${aspect} ${outputFormat}（cover crop）。不要重绘或改风格。`
      : locale === 'zh-TW'
        ? `將上傳圖片裁切／轉檔為 ${aspect} ${outputFormat}（cover crop）。不要重繪或改風格。`
        : `Crop/convert the uploaded image to ${aspect} ${outputFormat} (cover crop). Do not restyle or regenerate.`;

  return {
    title: titleFor(locale, 'convert'),
    description: (brief.content_topic ?? requirementSummary).slice(0, 200),
    steps: [
      {
        worker_ref: converter.worker_ref,
        role_label: converter.role_title,
        tier: converter.tier,
        prompt,
        reads: ['user_input'],
        writes: ['step_1_output'],
        expected_input: 'image',
        expected_output: 'image',
        config: {
          aspect_ratio: aspect,
          output_format: outputFormat,
          output_mime: outputFormat === 'png' ? 'image/png' : outputFormat === 'webp' ? 'image/webp' : 'image/jpeg',
          fit_mode: 'cover',
        },
      },
    ],
  };
}

/**
 * Deterministic image→image style-edit crew (image_editor).
 */
export function buildDeterministicI2iCrewPlan(
  requirementSummary: string,
  allowlist: PlannerWorkerContext[],
  options: DeterministicDraftOptions = {},
): CrewDraftPlan | null {
  const editor = pickWorkerFirst(allowlist, isImageEditorWorker);
  if (!editor) return null;

  const locale = localeFromUserText(requirementSummary);
  const brief = briefFromSummary(requirementSummary, options);
  const style = (brief.style_media ?? requirementSummary).slice(0, 200);
  const prompt =
    locale === 'zh-CN'
      ? `按用户指示编辑上传图片。目标风格：${style}。保留主体身份与构图，除非用户明确要求改变。`
      : locale === 'zh-TW'
        ? `依使用者指示編輯上傳圖片。目標風格：${style}。保留主體身分與構圖，除非使用者明確要求改變。`
        : `Edit the uploaded image per the user instruction. Target style: ${style}. Preserve subject identity and layout unless asked to change them.`;

  return {
    title: titleFor(locale, 'i2i'),
    description: (brief.content_topic ?? requirementSummary).slice(0, 200),
    steps: [
      {
        worker_ref: editor.worker_ref,
        role_label: editor.role_title,
        tier: editor.tier,
        prompt,
        reads: ['user_input'],
        writes: ['step_1_output'],
        expected_input: 'image',
        expected_output: 'image',
      },
    ],
  };
}

/**
 * Keep deterministic worker_refs / MIME / step count / brief-based prompts.
 * Adopt LLM title/description only (prompts stay locked to confirmed brief).
 */
export function mergeLockedSkeletonPrompts(
  skeleton: CrewDraftPlan,
  llmPlan: CrewDraftPlan,
): CrewDraftPlan {
  return {
    title: llmPlan.title?.trim() || skeleton.title,
    description: llmPlan.description?.trim() || skeleton.description,
    steps: skeleton.steps.map((step) => ({ ...step })),
  };
}

/** Allowlist has a PDF assembler worker. */
export function allowlistHasPdfAssembler(allowlist: PlannerWorkerContext[]): boolean {
  return allowlist.some(isPdfAssembler);
}

/** Allowlist has an I2V / video worker. */
export function allowlistHasVideoWorker(allowlist: PlannerWorkerContext[]): boolean {
  return allowlist.some(isVideoWorker);
}

/** Allowlist has a T2I / image worker. */
export function allowlistHasImageWorker(allowlist: PlannerWorkerContext[]): boolean {
  return allowlist.some(isGenerativeImageDesigner);
}
