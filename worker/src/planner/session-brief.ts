/**
 * Brief V2 — multi-goal non-mutually-exclusive session brief.
 * Dual-read: V1 four-field JSON upgrades deterministically; writes always V2.
 */

import {
  emptyAssetState,
  isFamilyBriefComplete,
  missingBriefSlots,
  type BriefAssetState,
} from './capability-family';
import type { PlannerBriefField } from './types';

export type { BriefAssetState, CapabilityFamily } from './capability-family';
export { briefAssetStateFromMimes, emptyAssetState, inferCapabilityFamily, isReadyToBuild } from './capability-family';

export type BriefGoals = {
  research: boolean;
  text: boolean;
  image: boolean;
  video: boolean;
  document: boolean;
  transform: boolean;
};

export type BriefConstraints = {
  word_count?: string | null;
  pages?: string | null;
  duration?: string | null;
  image_count?: string | null;
  format?: string | null;
  /** Still-image aspect, e.g. 16:9 — typed crop/convert lock. */
  aspect?: string | null;
};

/** Canonical session brief (V2). V1 fields remain for backward-compatible readers. */
export type SessionBrief = {
  version: 2;
  /** Primary deliverable label (compat / display) */
  deliverable: string | null;
  /** Non-exclusive deliverable ids: pdf | docx | markdown | image | video | … */
  deliverables: string[];
  goals: BriefGoals;
  content_topic: string | null;
  style_media: string | null;
  scale: string | null;
  /** Research methodology/depth when goals.research is true (e.g. 'quick', 'thorough'). */
  research_kind: string | null;
  constraints: BriefConstraints;
  confirmed: boolean;
  /** Conditional slot when goals.research — not an 8th family. */
  research_kind: string | null;
  /** User refused a required source asset — blocking gap, never silent downgrade. */
  source_refused: boolean;
};

export function emptyGoals(): BriefGoals {
  return {
    research: false,
    text: false,
    image: false,
    video: false,
    document: false,
    transform: false,
  };
}

export function emptyBrief(): SessionBrief {
  return {
    version: 2,
    deliverable: null,
    deliverables: [],
    goals: emptyGoals(),
    content_topic: null,
    style_media: null,
    scale: null,
    research_kind: null,
    constraints: {},
    confirmed: false,
    research_kind: null,
    source_refused: false,
  };
}

function asTrimmed(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const t = value.trim();
  return t.length > 0 ? t.slice(0, 500) : null;
}

function normalizeGoals(
  raw: unknown,
  base: BriefGoals = emptyGoals(),
): BriefGoals {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...base };
  const g = raw as Record<string, unknown>;
  return {
    research: typeof g.research === 'boolean' ? g.research : base.research,
    text: typeof g.text === 'boolean' ? g.text : base.text,
    image: typeof g.image === 'boolean' ? g.image : base.image,
    video: typeof g.video === 'boolean' ? g.video : base.video,
    document: typeof g.document === 'boolean' ? g.document : base.document,
    transform: typeof g.transform === 'boolean' ? g.transform : base.transform,
  };
}

function normalizeConstraints(
  raw: unknown,
  base: BriefConstraints = {},
): BriefConstraints {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...base };
  const c = raw as Record<string, unknown>;
  return {
    word_count: asTrimmed(c.word_count) ?? base.word_count ?? null,
    pages: asTrimmed(c.pages) ?? base.pages ?? null,
    duration: asTrimmed(c.duration) ?? base.duration ?? null,
    image_count: asTrimmed(c.image_count) ?? base.image_count ?? null,
    format: asTrimmed(c.format) ?? base.format ?? null,
    aspect: asTrimmed(c.aspect) ?? base.aspect ?? null,
  };
}

function uniqDeliverables(list: string[]): string[] {
  const out: string[] = [];
  for (const item of list) {
    const t = item.trim().toLowerCase();
    if (!t || out.includes(t)) continue;
    out.push(t);
  }
  return out.slice(0, 8);
}

/** Negation-first: explicit no-image phrases win over substring「插圖」. */
export function explicitlyDeclinesIllustrations(text: string): boolean {
  return /無需插圖|无需插图|不要插圖|不要插图|不用插圖|不用插图|刪除插圖|删除插图|移除插圖|移除插图|純文字|纯文字|text[\s-]?only|no[\s-]?images?|no[\s-]?illustrat|without[\s-]?illustrat|(?:remove|delete)\s+(?:the\s+)?(?:images?|illustrations?)/i.test(
    text,
  );
}

/** Positive illustration intent — only after negation check. */
export function explicitlyWantsIllustrations(text: string): boolean {
  if (explicitlyDeclinesIllustrations(text)) return false;
  return /圖文並茂|图文并茂|圖文并茂|图文並茂|含插圖|含插图|需要插圖|需要插图|要插圖|要插图|配圖|配图|有插圖|有插图|with[\s-]?illustrat|illustrated|圖文\s*pdf|图文\s*pdf|插圖\s*pdf|插图\s*pdf/i.test(
    text,
  );
}

/**
 * True when style_media is just the illustration flag (e.g. "含插圖", "illustrated")
 * but does NOT specify a visual style (clean/cinematic/illustration).
 * Two-phase Grill: after picking illustrated, we still need to ask for visual style.
 */
export function isIllustrationFlagOnly(styleMedia: string | null): boolean {
  if (!styleMedia?.trim()) return false;
  const s = styleMedia.trim().toLowerCase();
  return /^(含插[圖图]|需要插[圖图]|要插[圖图]|illustrated|with[\s-]?illustrat(ions?)?|needs?[\s-]?illustrat(ions?)?)$/i.test(
    s,
  );
}

/**
 * Valid visual style ids for illustrated documents (after illustration flag is set).
 * These are the server-owned copy ids from imageStyleCopy.
 */
export const VISUAL_STYLE_IDS = new Set(['clean', 'cinematic', 'illustration']);

/** Derive goals + deliverables from a primary deliverable / style blob. */
export function deriveGoalsAndDeliverables(brief: {
  deliverable?: string | null;
  deliverables?: string[];
  style_media?: string | null;
  content_topic?: string | null;
  goals?: Partial<BriefGoals>;
}): { deliverables: string[]; goals: BriefGoals } {
  // Structured Turn goals are the language-agnostic semantic source of truth.
  // Deterministic field parsing below only adds safe format fallbacks and applies
  // explicit negation; it must not erase a modality merely because style text is
  // written in a language the fallback parser does not recognize.
  const prior = brief.goals ?? {};
  const goals: BriefGoals = {
    research: Boolean(prior.research),
    text: Boolean(prior.text),
    image: Boolean(prior.image),
    video: Boolean(prior.video),
    document: Boolean(prior.document),
    transform: Boolean(prior.transform),
  };
  let deliverables = uniqDeliverables(brief.deliverables ?? []);
  const d = (brief.deliverable ?? '').toLowerCase();
  const style = brief.style_media ?? '';
  const blob = [brief.deliverable, brief.style_media, brief.content_topic]
    .filter(Boolean)
    .join(' ');

  if (/docx|\bword\b/.test(d) || deliverables.includes('docx')) {
    if (!deliverables.includes('docx')) deliverables.push('docx');
    goals.document = true;
    goals.text = true;
  }
  if (/^pdf$|pdf\s*文件|pdf\s*文档|圖文\s*pdf/.test(d) || deliverables.includes('pdf')) {
    if (!deliverables.includes('pdf')) deliverables.push('pdf');
    goals.document = true;
    goals.text = true;
  }
  if (/markdown|\.md\b|純文字|纯文字/.test(d) || deliverables.includes('markdown')) {
    if (!deliverables.includes('markdown')) deliverables.push('markdown');
    goals.text = true;
  }
  if (/^image$|t2i|壁紙|壁纸/.test(d) || deliverables.includes('image')) {
    if (!deliverables.includes('image')) deliverables.push('image');
    goals.image = true;
  }
  if (/video|i2v|影片|视频/.test(d) || deliverables.includes('video')) {
    if (!deliverables.includes('video')) deliverables.push('video');
    goals.video = true;
  }
  if (/研究|research/.test(blob)) goals.research = true;

  // Negation-first illustration intent (style_media is authoritative for docs).
  if (
    explicitlyDeclinesIllustrations(style) ||
    (!style.trim() && explicitlyDeclinesIllustrations(blob))
  ) {
    goals.image = false;
  } else if (
    explicitlyWantsIllustrations(style) ||
    (!style.trim() && explicitlyWantsIllustrations(blob))
  ) {
    goals.image = true;
  } else if (deliverables.includes('image') || /^image$|t2i|壁紙|壁纸/.test(d)) {
    goals.image = true;
  }

  if (/document|報告|报告|計劃|计划|pdf|docx/.test(d)) {
    goals.document = true;
    goals.text = true;
  }

  if (!deliverables.length && brief.deliverable?.trim()) {
    deliverables = [brief.deliverable.trim().toLowerCase()];
  }

  return { deliverables: uniqDeliverables(deliverables), goals };
}

/** Upgrade any stored brief_json (V1 or V2) to SessionBrief V2. */
export function parseSessionBrief(raw: string | null | undefined): SessionBrief {
  if (!raw?.trim()) return emptyBrief();
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return normalizeBriefPatch(parsed, emptyBrief());
  } catch {
    return emptyBrief();
  }
}

/** Serialize for persistence — always V2. */
export function serializeSessionBrief(brief: SessionBrief): string {
  const derived = deriveGoalsAndDeliverables(brief);
  const primary =
    brief.deliverable?.trim() ||
    derived.deliverables[0] ||
    null;
  const out: SessionBrief = {
    version: 2,
    deliverable: primary,
    deliverables: derived.deliverables.length
      ? derived.deliverables
      : primary
        ? [primary]
        : [],
    goals: derived.goals,
    content_topic: brief.content_topic,
    style_media: brief.style_media,
    scale: brief.scale,
    constraints: brief.constraints ?? {},
    confirmed: brief.confirmed,
    research_kind: brief.research_kind,
    source_refused: brief.source_refused,
  };
  return JSON.stringify(out);
}

export function normalizeBriefPatch(
  patch: Record<string, unknown> | null | undefined,
  base: SessionBrief = emptyBrief(),
): SessionBrief {
  if (!patch || typeof patch !== 'object') return { ...base, goals: { ...base.goals } };

  const deliverable =
    asTrimmed(patch.deliverable) ??
    asTrimmed(patch.deliverable_type) ??
    base.deliverable;
  const content_topic =
    asTrimmed(patch.content_topic) ??
    asTrimmed(patch.content) ??
    asTrimmed(patch.topic) ??
    base.content_topic;
  const style_media =
    asTrimmed(patch.style_media) ??
    asTrimmed(patch.style) ??
    asTrimmed(patch.media) ??
    base.style_media;
  const scale = asTrimmed(patch.scale) ?? base.scale;

  let confirmed = base.confirmed;
  if (typeof patch.confirmed === 'boolean') confirmed = patch.confirmed;

  const deliverablesRaw = Array.isArray(patch.deliverables)
    ? patch.deliverables.filter((x): x is string => typeof x === 'string')
    : base.deliverables;

  const draft = {
    deliverable,
    deliverables: deliverablesRaw,
    style_media,
    content_topic,
    goals: normalizeGoals(patch.goals, base.goals),
  };
  const derived = deriveGoalsAndDeliverables(draft);

  const research_kind = asTrimmed(patch.research_kind) ?? base.research_kind;
  const source_refused =
    typeof patch.source_refused === 'boolean' ? patch.source_refused : base.source_refused;

  return {
    version: 2,
    deliverable,
    deliverables: derived.deliverables,
    goals: derived.goals,
    content_topic,
    style_media,
    scale,
    constraints: normalizeConstraints(patch.constraints, base.constraints),
    confirmed,
    research_kind,
    source_refused,
  };
}

/**
 * Explicit illustration required/forbidden on `base` must not be reversed by an
 * inferred LLM patch. Only an *explicit* opposite phrase in the patch may flip it.
 */
function enforceIllustrationIntentPrecedence(
  base: SessionBrief,
  merged: SessionBrief,
  patch: Partial<SessionBrief> | null | undefined,
): SessionBrief {
  // A structured semantic patch that explicitly carries image=true/false is an
  // intentional Turn decision. The Turn prompt requires unchanged goals to be
  // copied forward and explicit removals to be represented here.
  if (typeof patch?.goals?.image === 'boolean') {
    return merged;
  }

  const baseStyle = base.style_media ?? '';
  const baseBlob = [base.deliverable, base.style_media, base.content_topic]
    .filter(Boolean)
    .join(' ');
  const patchStyle =
    patch && patch.style_media !== undefined ? String(patch.style_media ?? '') : null;

  const baseDeclines =
    explicitlyDeclinesIllustrations(baseStyle) ||
    (!baseStyle.trim() && explicitlyDeclinesIllustrations(baseBlob));
  const baseWants =
    !baseDeclines &&
    (explicitlyWantsIllustrations(baseStyle) ||
      (!baseStyle.trim() && explicitlyWantsIllustrations(baseBlob)));

  if (baseDeclines) {
    if (patchStyle !== null && explicitlyWantsIllustrations(patchStyle)) {
      return merged;
    }
    if (merged.goals.image || explicitlyWantsIllustrations(merged.style_media ?? '')) {
      return {
        ...merged,
        style_media: base.style_media ?? '文字為主，無需插圖',
        goals: { ...merged.goals, image: false },
      };
    }
    return merged;
  }

  if (baseWants) {
    if (patchStyle !== null && explicitlyDeclinesIllustrations(patchStyle)) {
      return merged;
    }
    if (
      !explicitlyWantsIllustrations(merged.style_media ?? '') ||
      merged.goals.image === false
    ) {
      return {
        ...merged,
        style_media:
          explicitlyWantsIllustrations(merged.style_media ?? '')
            ? merged.style_media
            : base.style_media?.trim() || '含插圖',
        goals: { ...merged.goals, image: true },
      };
    }
  }

  return merged;
}

export function mergeBrief(
  base: SessionBrief,
  patch: Partial<SessionBrief> | null | undefined,
): SessionBrief {
  if (!patch) return { ...base, goals: { ...base.goals }, constraints: { ...base.constraints } };
  // Structured goals are copied forward by Turn and explicitly changed when the
  // latest user message adds/removes a modality. Preserve those booleans even
  // when style/deliverable text also changes.
  const seedGoals = patch.goals
    ? { ...base.goals, ...patch.goals }
    : { ...base.goals };

  const merged = {
    ...base,
    deliverable: patch.deliverable !== undefined ? patch.deliverable : base.deliverable,
    deliverables:
      patch.deliverables !== undefined ? patch.deliverables : base.deliverables,
    goals: seedGoals as BriefGoals,
    content_topic:
      patch.content_topic !== undefined ? patch.content_topic : base.content_topic,
    style_media: patch.style_media !== undefined ? patch.style_media : base.style_media,
    scale: patch.scale !== undefined ? patch.scale : base.scale,
    research_kind:
      patch.research_kind !== undefined ? patch.research_kind : base.research_kind,
    constraints: patch.constraints
      ? { ...base.constraints, ...patch.constraints }
      : { ...base.constraints },
    confirmed: patch.confirmed !== undefined ? patch.confirmed : base.confirmed,
    research_kind:
      patch.research_kind !== undefined ? patch.research_kind : base.research_kind,
    source_refused:
      patch.source_refused !== undefined ? patch.source_refused : base.source_refused,
  };
  const derived = deriveGoalsAndDeliverables(merged);
  const next: SessionBrief = {
    ...merged,
    version: 2,
    deliverables: derived.deliverables,
    goals: derived.goals,
  };
  return preserveServerLocks(base, enforceIllustrationIntentPrecedence(base, next, patch));
}

/** Server token locks are OR-only: GLM/patch cannot silently unset them. */
function preserveServerLocks(base: SessionBrief, next: SessionBrief): SessionBrief {
  const goals = { ...next.goals };
  if (base.goals.document) {
    goals.document = true;
    goals.text = true;
  }
  if (base.goals.research) goals.research = true;
  if (base.goals.transform) goals.transform = true;

  const deliverables = [...next.deliverables];
  for (const id of base.deliverables) {
    if (['pdf', 'docx', 'xlsx', 'pptx'].includes(id) && !deliverables.includes(id)) {
      deliverables.push(id);
    }
  }

  const constraints = { ...next.constraints };
  const lockedFormat = (base.constraints.format ?? '').trim().toLowerCase();
  const nextFormat = (constraints.format ?? '').trim().toLowerCase();
  if (lockedFormat && ['pdf', 'docx', 'xlsx', 'pptx', 'jpeg', 'jpg', 'png', 'webp'].includes(lockedFormat)) {
    if (!nextFormat || /^(md|markdown|text)$/i.test(nextFormat)) {
      constraints.format = base.constraints.format;
    }
  }
  if (base.constraints.aspect && !constraints.aspect) {
    constraints.aspect = base.constraints.aspect;
  }

  let deliverable = next.deliverable;
  if (
    base.goals.document &&
    (!deliverable || /^(markdown|md|text)$/i.test(deliverable))
  ) {
    deliverable = base.deliverable ?? deliverables.find((d) =>
      ['pdf', 'docx', 'xlsx', 'pptx'].includes(d),
    ) ?? 'pdf';
  }

  return { ...next, goals, deliverables, constraints, deliverable };
}

/**
 * Ready to show confirmation = all material slots filled.
 * Deliverable+topic alone is not enough — otherwise style/scale defaults
 * get presented as if the user already confirmed them.
 */
export function isBriefReadyToConfirm(
  brief: SessionBrief,
  assets: BriefAssetState = emptyAssetState(),
): boolean {
  return isBriefComplete(brief, assets);
}

export function isBriefComplete(
  brief: SessionBrief,
  assets: BriefAssetState = emptyAssetState(),
): boolean {
  return isFamilyBriefComplete(brief, assets);
}

export function missingBriefFields(
  brief: SessionBrief,
  assets: BriefAssetState = emptyAssetState(),
): PlannerBriefField[] {
  return missingBriefSlots(brief, assets);
}

function isDocumentBrief(brief: SessionBrief): boolean {
  return (
    brief.goals.document ||
    briefIsPdf(brief) ||
    briefIsDocx(brief) ||
    briefIsMarkdown(brief)
  );
}

function defaultStyleFor(brief: SessionBrief): string {
  const blob = [brief.deliverable, brief.style_media, brief.content_topic]
    .filter(Boolean)
    .join(' ');
  // Explicit user intent always beats deliverable-type inferred defaults.
  if (explicitlyDeclinesIllustrations(brief.style_media ?? '') || explicitlyDeclinesIllustrations(blob)) {
    return '文字為主，無需插圖';
  }
  if (brief.goals.image || explicitlyWantsIllustrations(blob)) {
    return '含插圖';
  }
  const d = (brief.deliverable ?? '').toLowerCase();
  if (/pdf|docx|document|markdown|報告|报告|計劃|计划/.test(d)) return '文字為主，無需插圖';
  if (/image|t2i|壁紙|壁纸|圖|图/.test(d)) return '靜幀插畫／壁紙';
  if (/video|i2v|影片|视频/.test(d)) return '圖片轉動畫面';
  return '依使用者描述';
}

function defaultScaleFor(brief: SessionBrief): string {
  const d = (brief.deliverable ?? '').toLowerCase();
  const illustrated =
    brief.goals.image ||
    explicitlyWantsIllustrations(
      [brief.deliverable, brief.style_media, brief.content_topic].filter(Boolean).join(' '),
    );
  if (/pdf|docx|document|markdown|報告|报告|計劃|计划/.test(d)) {
    return illustrated ? '約 1500–2500 字／3–5 張圖' : '約 1500–2500 字';
  }
  if (/image|t2i|壁紙|壁纸|圖|图/.test(d)) return '1 張圖';
  if (/video|i2v|影片|视频/.test(d)) return '≤5 秒、約 480p';
  return '依合理預設';
}

export function applyBriefDefaults(brief: SessionBrief): SessionBrief {
  const next = {
    ...brief,
    style_media: brief.style_media?.trim() || defaultStyleFor(brief),
    scale: brief.scale?.trim() || defaultScaleFor(brief),
  };
  return mergeBrief(next, {});
}

function localizeGeneratedStyle(
  style: string | null,
  locale: 'zh-TW' | 'zh-CN' | 'en',
): string | null {
  if (!style) return style;
  if (/^含插[圖图]$/.test(style)) {
    return locale === 'en' ? 'with illustrations' : locale === 'zh-CN' ? '含插图' : '含插圖';
  }
  if (/^文字[為为]主[，,、 ]*無需插[圖图]$/.test(style)) {
    return locale === 'en'
      ? 'text-first, no illustrations'
      : locale === 'zh-CN'
        ? '文字为主，无需插图'
        : '文字為主，無需插圖';
  }
  if (/^圖片轉動畫面$/.test(style)) {
    return locale === 'en' ? 'image-to-video' : locale === 'zh-CN' ? '图片转动画面' : style;
  }
  if (/^壁紙／靜幀$/.test(style)) {
    return locale === 'en' ? 'wallpaper / still image' : locale === 'zh-CN' ? '壁纸／静帧' : style;
  }
  return style;
}

function localizeGeneratedScale(
  scale: string | null,
  locale: 'zh-TW' | 'zh-CN' | 'en',
): string | null {
  if (!scale) return scale;
  if (locale === 'en') {
    if (/1500[–\-]2500.*3[–\-]5.*[張张]圖/.test(scale)) {
      return 'Medium (~1500–2500 words / 3–5 images)';
    }
    if (/800.*2[–\-]3.*[張张]圖/.test(scale)) return 'Short (~800 words / 2–3 images)';
    if (/3000\+.*6[–\-]10.*[張张]圖/.test(scale)) {
      return 'Longer (3000+ words / 6–10 images)';
    }
    if (/1500[–\-]2500.*字/.test(scale)) return 'Medium (~1500–2500 words)';
    if (/800.*字/.test(scale)) return 'Short (~800 words)';
    if (/3000\+.*字/.test(scale)) return 'Longer (3000+ words)';
    if (/1\s*[張张]圖/.test(scale)) return '1 image';
    if (/5\s*秒|5\s*s|480p/i.test(scale)) return '≤5 seconds, about 480p';
    return scale;
  }
  if (locale === 'zh-CN') {
    return scale
      .replaceAll('約', '约')
      .replaceAll('張', '张')
      .replaceAll('圖', '图')
      .replaceAll('較', '较')
      .replaceAll('長', '长');
  }
  return scale;
}

/** Locale-aware confirmation blurb — never invents “no illustrations” over explicit intent. */
export function formatBriefConfirmationRecommendation(
  brief: SessionBrief,
  locale: 'zh-TW' | 'zh-CN' | 'en',
): string {
  const filled = applyBriefDefaults(brief);
  const style = localizeGeneratedStyle(filled.style_media, locale);
  const scale = localizeGeneratedScale(filled.scale, locale);
  if (locale === 'zh-CN') {
    return `确认需求：交付物=${filled.deliverable}；主题=${filled.content_topic}；风格=${style}；规模=${scale}。点「建立 Crew」后我再起草私有 My Crew。`;
  }
  if (locale === 'zh-TW') {
    return `確認需求：交付物=${filled.deliverable}；主題=${filled.content_topic}；風格=${style}；規模=${scale}。點「建立 Crew」後我再起草私有 My Crew。`;
  }
  return `Confirm brief: deliverable=${filled.deliverable}; topic=${filled.content_topic}; style=${style}; scale=${scale}. Tap Build Crew when you want me to draft a private My Crew.`;
}

export function briefWantsIllustrations(brief: SessionBrief): boolean {
  const style = brief.style_media ?? '';
  const blob = [brief.style_media, brief.content_topic, brief.deliverable]
    .filter(Boolean)
    .join(' ');
  // Explicit no-image always wins — never let sticky goals.image override.
  if (
    explicitlyDeclinesIllustrations(style) ||
    (!style.trim() && explicitlyDeclinesIllustrations(blob))
  ) {
    return false;
  }
  if (
    explicitlyWantsIllustrations(style) ||
    (!style.trim() && explicitlyWantsIllustrations(blob))
  ) {
    return true;
  }
  return brief.goals.image;
}

/**
 * Normalize a confirmed brief before skeleton/draft: resolve contradictions,
 * recompute goals, clear sticky image when style declines illustrations.
 */
export function normalizeConfirmedBrief(brief: SessionBrief): SessionBrief {
  const withDefaults = applyBriefDefaults({ ...brief, goals: { ...brief.goals } });
  const derived = deriveGoalsAndDeliverables(withDefaults);
  const next: SessionBrief = {
    ...withDefaults,
    version: 2,
    deliverables: derived.deliverables,
    goals: derived.goals,
    confirmed: brief.confirmed,
  };
  if (!briefWantsIllustrations(next)) {
    next.goals = { ...next.goals, image: false };
  }
  return next;
}

export function briefIsPdf(brief: SessionBrief): boolean {
  if (brief.deliverables.includes('pdf')) return true;
  const d = (brief.deliverable ?? '').trim().toLowerCase();
  if (d === 'pdf') return true;
  if (brief.goals.document && (brief.constraints.format ?? 'pdf') === 'pdf') return true;
  return false;
}

export function briefIsDocx(brief: SessionBrief): boolean {
  if (brief.deliverables.includes('docx')) return true;
  const d = (brief.deliverable ?? '').trim().toLowerCase();
  return d === 'docx' || d === 'word';
}

export function briefIsMarkdown(brief: SessionBrief): boolean {
  if (brief.deliverables.includes('markdown')) return true;
  const d = (brief.deliverable ?? '').trim().toLowerCase();
  return d === 'markdown' || d === 'md' || d === 'text';
}

export function briefIsT2i(brief: SessionBrief): boolean {
  if (brief.goals.document || briefIsPdf(brief) || briefIsDocx(brief) || briefIsMarkdown(brief)) {
    return false;
  }
  // Image transform (I2I) is not blank-canvas T2I.
  if (brief.goals.transform) return false;
  if (brief.goals.image && !brief.goals.video) return true;
  const d = (brief.deliverable ?? '').trim().toLowerCase();
  return d === 'image' || d === 't2i';
}

/** Still-image edit (I2I) — typed transform goal with image, not video/doc. */
export function briefIsI2i(brief: SessionBrief): boolean {
  if (brief.goals.video || brief.goals.document) return false;
  if (briefIsPdf(brief) || briefIsDocx(brief) || briefIsMarkdown(brief)) return false;
  return Boolean(brief.goals.transform && brief.goals.image);
}

/**
 * Typed asset hint: ready image attachment(s) + still-image goal → transform (I2I).
 * Does not inspect user language — only MIME/ownership-proven assets + goals.
 */
export function applyTypedSourceImageTransform(
  brief: SessionBrief,
  hasReadyImageAsset: boolean,
): SessionBrief {
  if (!hasReadyImageAsset) return brief;
  if (brief.goals.video || brief.goals.document) return brief;
  if (briefIsPdf(brief) || briefIsDocx(brief) || briefIsMarkdown(brief)) return brief;
  // Still-image work with a seed image is transform, not blank-canvas T2I.
  if (!brief.goals.image && (brief.deliverable ?? '').trim().toLowerCase() !== 'image') {
    return brief;
  }
  if (brief.goals.transform) return brief;
  return mergeBrief(brief, {
    goals: { ...brief.goals, image: true, transform: true },
    deliverable: brief.deliverable?.trim() || 'image',
    deliverables: brief.deliverables.includes('image')
      ? brief.deliverables
      : [...brief.deliverables, 'image'],
  });
}

export function briefIsI2v(brief: SessionBrief): boolean {
  if (brief.goals.video) return true;
  const d = (brief.deliverable ?? '').trim().toLowerCase();
  return d === 'video' || d === 'i2v' || d === 'mp4';
}

/** Concise task summary for UI / draft routing — no raw Goals/Deliverables dump. */
export function briefToRequirementSummary(brief: SessionBrief): string {
  const parts = [
    brief.content_topic ? `Topic: ${brief.content_topic}` : null,
    brief.style_media ? `Style: ${brief.style_media}` : null,
    brief.scale ? `Scale: ${brief.scale}` : null,
    brief.deliverable ? `Output: ${brief.deliverable}` : null,
  ].filter(Boolean);
  return parts.join('\n').slice(0, 800);
}

function switchPrimaryDeliverable(
  brief: SessionBrief,
  deliverable: string,
): SessionBrief {
  const changed = brief.deliverable !== deliverable;
  return {
    ...brief,
    deliverable,
    deliverables: [deliverable],
    goals: changed
      ? {
          ...brief.goals,
          text: false,
          image: false,
          video: false,
          document: false,
        }
      : { ...brief.goals },
    ...(changed
      ? {
          style_media: null,
          scale: null,
          constraints: {},
        }
      : {}),
  };
}

export function applyExplicitUserOverrides(_text: string, prev: SessionBrief): SessionBrief {
  void prev;
  throw new Error(
    'applyExplicitUserOverrides is test-only. Import from planner/test-fixtures/keyword-intent.',
  );
}

export function applyChoiceToBrief(
  brief: SessionBrief,
  briefField: PlannerBriefField | null | undefined,
  choiceId: string,
  choiceLabel?: string,
): SessionBrief | null {
  const id = choiceId.trim().toLowerCase();
  if (!id) return null;
  const field = briefField ?? 'deliverable';
  let next = { ...brief, goals: { ...brief.goals }, deliverables: [...brief.deliverables] };

  if (field === 'confirm') {
    if (id === 'confirm' || id === 'ready' || id === 'yes') {
      // Legacy confirm choice: apply defaults but do not elevate brief.confirmed —
      // new crews draft only via POST build-crew CTA.
      next = applyBriefDefaults(next);
      next.confirmed = false;
      return mergeBrief(next, {});
    }
    if (id === 'edit' || id === 'no' || id === 'revise') {
      next.confirmed = false;
      return next;
    }
    return null;
  }

  if (field === 'deliverable') {
    // Keep goals; clear confirmed so we do not immediately re-draft the same gap.
    if (id === 'ack_capability_gap' || id === 'keep_goals') {
      next.confirmed = false;
      return mergeBrief(next, {});
    }
    if (id === 'pdf' || id === 'illustrated-pdf') {
      next = switchPrimaryDeliverable(next, 'pdf');
      next.goals.document = true;
      next.goals.text = true;
      if (id === 'illustrated-pdf') {
        next.style_media = '含插圖';
        next.goals.image = true;
      }
      return mergeBrief(next, {});
    }
    if (id === 'docx' || id === 'word') {
      next = switchPrimaryDeliverable(next, 'docx');
      next.goals.document = true;
      next.goals.text = true;
      return mergeBrief(next, {});
    }
    if (id === 'markdown' || id === 'md' || id === 'text') {
      next = switchPrimaryDeliverable(next, 'markdown');
      next.goals.text = true;
      return mergeBrief(next, {});
    }
    if (id === 'image' || id === 't2i' || id === 'wallpaper') {
      next = switchPrimaryDeliverable(next, 'image');
      next.goals.image = true;
      next.goals.document = false;
      if (id === 'wallpaper' || !next.style_media) {
        next.style_media = '壁紙／靜幀';
      }
      return mergeBrief(next, {});
    }
    if (id === 'video' || id === 'i2v') {
      next = switchPrimaryDeliverable(next, 'video');
      next.style_media = '圖片轉動畫面';
      next.goals.video = true;
      return mergeBrief(next, {});
    }
    return null;
  }

  if (field === 'style_media') {
    // P1-5: never silently delete sticky image goal via text-only.
    // When image is already false (typical text PDF), text-only must apply.
    if (id === 'text-only' || id === 'text_only' || id === 'no-illustrations') {
      if (next.goals.image) {
        return null;
      }
      next.style_media = '文字為主，無需插圖';
      next.goals.image = false;
      return mergeBrief(next, {});
    }
    if (id === 'ack_capability_gap' || id === 'keep_goals') {
      // Neutral gap acknowledgement — goals unchanged; unconfirm so draft does not
      // immediately re-hit the same capability_gap (infinite "稍後再試" loop).
      next.confirmed = false;
      return mergeBrief(next, {});
    }
    if (id === 'confirm_downgrade_no_images') {
      next.style_media = 'text-first (user confirmed downgrade)';
      next.goals.image = false;
      return mergeBrief(next, {});
    }
    if (id === 'illustrated' || id === 'with-illustrations') {
      next.goals.image = true;
      // Second pick (already flag-only) upgrades to a default visual style so Grill can confirm.
      if (isIllustrationFlagOnly(next.style_media) || next.style_media === '含插圖') {
        next.style_media = '清晰寫實';
      } else {
        next.style_media = '含插圖';
      }
      return mergeBrief(next, {});
    }
    if (VISUAL_STYLE_IDS.has(id)) {
      const styleLabels: Record<string, string> = {
        clean: '清晰寫實',
        cinematic: '電影感',
        illustration: '插畫風',
      };
      next.style_media = choiceLabel?.trim().slice(0, 200) || styleLabels[id] || id;
      next.goals.image = true;
      return mergeBrief(next, {});
    }
    // Wallpaper is a still-image deliverable cue — only when not already a document brief.
    if (id === 'wallpaper') {
      if (briefIsPdf(next) || briefIsDocx(next) || briefIsMarkdown(next) || next.goals.document) {
        return null;
      }
      next.style_media = '壁紙／靜幀';
      next.goals.image = true;
      return mergeBrief(next, {});
    }
    if (choiceLabel?.trim()) {
      next.style_media = choiceLabel.trim().slice(0, 200);
      return mergeBrief(next, {});
    }
    return null;
  }

  if (field === 'scale') {
    if (id === 'short') {
      next.scale = briefWantsIllustrations(next)
        ? '短（約 800 字／2–3 張圖）'
        : '短（約 800 字）';
    } else if (id === 'medium') {
      next.scale = briefWantsIllustrations(next)
        ? '中（約 1500–2500 字／3–5 張圖）'
        : '中（約 1500–2500 字）';
    } else if (id === 'long') {
      next.scale = briefWantsIllustrations(next)
        ? '較長（3000+ 字／6–10 張圖）'
        : '較長（3000+ 字）';
    } else if (id === '5s' || id === '480p') next.scale = '≤5 秒、約 480p';
    else if (id === '1' || id === '1x') next.scale = '1 張圖';
    else if (id === '4') next.scale = '4 張圖';
    else if (id === '2k') next.scale = '約 2K／1 張';
    else if (choiceLabel?.trim()) next.scale = choiceLabel.trim().slice(0, 80);
    else return null;
    return mergeBrief(next, {});
  }

  if (field === 'content_topic') {
    if (id === 'other') return next;
    if (choiceLabel?.trim()) {
      next.content_topic = choiceLabel.trim().slice(0, 400);
      return mergeBrief(next, {});
    }
    if (id === 'promo') {
      next.content_topic = '產品推廣計劃';
      return mergeBrief(next, {});
    }
    if (id === 'report') {
      next.content_topic = '工作／研究報告';
      return mergeBrief(next, {});
    }
    return null;
  }

  if (field === 'research_kind') {
    const kindLabels: Record<string, string> = {
      market: '市場研究',
      academic: '學術研究',
      competitive: '競品分析',
      internal: '內部研究',
      quick: '快速摘要',
      thorough: '深入調查',
      comprehensive: '完整分析',
    };
    if (id in kindLabels) {
      next.research_kind =
        choiceLabel?.trim().slice(0, 80) ||
        (id === 'quick' || id === 'thorough' || id === 'comprehensive'
          ? kindLabels[id]
          : id);
    } else if (id === 'other' && choiceLabel?.trim()) {
      next.research_kind = choiceLabel.trim().slice(0, 80);
    } else if (choiceLabel?.trim()) {
      next.research_kind = choiceLabel.trim().slice(0, 200);
    } else return null;
    next.goals.research = true;
    next.goals.text = true;
    return mergeBrief(next, {});
  }

  if (field === 'source_asset') {
    if (id === 'refuse_source' || id === 'no_source') {
      next.source_refused = true;
      next.confirmed = false;
      return mergeBrief(next, {});
    }
    if (id === 'upload_source' || id === 'retry_upload' || id === 'have_source') {
      next.source_refused = false;
      return mergeBrief(next, {});
    }
    if (id === 'ack_capability_gap' || id === 'keep_goals') {
      next.confirmed = false;
      return mergeBrief(next, {});
    }
    return null;
  }

  return null;
}

export function extractBriefFromUserText(_text: string, prev: SessionBrief): SessionBrief {
  void prev;
  throw new Error(
    'extractBriefFromUserText is test-only. Import from planner/test-fixtures/keyword-intent.',
  );
}

export function extractBriefPatchFromLlmJson(raw: unknown): Partial<SessionBrief> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const briefRaw = record.brief;
  if (!briefRaw || typeof briefRaw !== 'object' || Array.isArray(briefRaw)) {
    if (
      'deliverable' in record ||
      'content_topic' in record ||
      'style_media' in record ||
      'scale' in record ||
      'confirmed' in record ||
      'goals' in record ||
      'deliverables' in record ||
      'research_kind' in record
    ) {
      const normalized = normalizeBriefPatch(record, emptyBrief());
      return {
        version: 2,
        deliverable: normalized.deliverable,
        deliverables: normalized.deliverables,
        goals: normalized.goals,
        content_topic: normalized.content_topic,
        style_media: normalized.style_media,
        scale: normalized.scale,
        constraints: normalized.constraints,
        research_kind: normalized.research_kind,
        ...(typeof record.confirmed === 'boolean' ? { confirmed: record.confirmed } : {}),
      };
    }
    return null;
  }
  const normalized = normalizeBriefPatch(briefRaw as Record<string, unknown>, emptyBrief());
  const patch: Partial<SessionBrief> = { version: 2 };
  const src = briefRaw as Record<string, unknown>;
  if ('deliverable' in src || 'deliverable_type' in src) patch.deliverable = normalized.deliverable;
  if ('deliverables' in src) patch.deliverables = normalized.deliverables;
  if ('goals' in src) patch.goals = normalized.goals;
  if ('content_topic' in src || 'content' in src || 'topic' in src) {
    patch.content_topic = normalized.content_topic;
  }
  if ('style_media' in src || 'style' in src || 'media' in src) {
    patch.style_media = normalized.style_media;
  }
  if ('scale' in src) patch.scale = normalized.scale;
  if ('constraints' in src) patch.constraints = normalized.constraints;
  if ('research_kind' in src) patch.research_kind = normalized.research_kind;
  if (typeof src.confirmed === 'boolean') patch.confirmed = src.confirmed;
  return Object.keys(patch).length > 1 ? patch : null;
}
