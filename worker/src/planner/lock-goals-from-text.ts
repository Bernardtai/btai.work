/**
 * Closed bilingual token lock (zh + en). Server owns family signals.
 * OR-lock only: may add goals/deliverable; never silently remove unless
 * the latest user text explicitly negates.
 */

import type { BriefConstraints, SessionBrief } from './session-brief';

type AssetHint = {
  ready_image?: boolean;
};

const DOCUMENT_FORMAT_RE =
  /\bpdf\b|\bdocx\b|\bpptx\b|\bxlsx\b|\bpowerpoint\b|\bexcel\b|(?:^|[^\w])word(?:[^\w]|$)/i;
const DOCUMENT_NOUN_RE = /文件|文档|document/i;
const MAKE_DOCUMENT_RE = /做成|做一份|做一份|製成|制成|make(?:\s+it)?|create|result\s+as|as\s+a/i;
const RESEARCH_RE = /研究|research/i;
const ASPECT_RE = /\b16\s*[:：\/]\s*9\b|\b9\s*[:：\/]\s*16\b|\b1\s*[:：\/]\s*1\b|\b4\s*[:：\/]\s*3\b/;
const IMAGE_FORMAT_RE = /\b(?:jpe?g|png|webp)\b/i;
const IMAGE_NOUN_RE = /我的[圖图]|這[張张][圖图]|这[张张][图图]|[圖图]片|照片|image|photo|picture|pic\b/i;
const CROP_CONVERT_RE = /裁切|裁剪|轉檔|转档|轉成|转成|改成|crop|convert|resize|fit/i;
const RESTYLE_RE =
  /重風格|重风格|改畫風|改画风|畫風|画风|restyle|filter|濾鏡|滤镜|cinematic|水彩|賽博|赛博|cyberpunk|電影感|电影感/i;
const NEGATE_DOCUMENT_RE =
  /不要\s*pdf|不用\s*pdf|別做成\s*pdf|别做成\s*pdf|not\s+a\s+pdf|no\s+pdf|不要文件|不要文档/i;
const NEGATE_RESEARCH_RE = /不要研究|不用研究|no\s+research|not\s+research/i;

const PLACEHOLDER_STRIP_RE = new RegExp(
  [
    '幫我',
    '帮我',
    '請幫我',
    '请帮我',
    'please',
    'help\\s+me',
    'do\\s+the',
    'create\\s+a',
    'make\\s+it',
    'result\\s+as',
    'convert',
    'crop',
    '做成',
    '做一份',
    '做研究',
    '研究',
    'research',
    '文件',
    '文档',
    'document',
    '\\bpdf\\b',
    '\\bdocx\\b',
    '\\bjpe?g\\b',
    '\\bpng\\b',
    '\\bwebp\\b',
    '16\\s*[:：/]\\s*9',
    '9\\s*[:：/]\\s*16',
    '1\\s*[:：/]\\s*1',
    '我的[圖图]',
    '這[張张][圖图]',
    '这[张张][图图]',
    '[圖图]片',
    '照片',
    'image',
    'photo',
    'picture',
    '裁切',
    '裁剪',
    '轉檔',
    '转档',
    '轉成',
    '转成',
    '改成',
    '並',
    'and',
    'the',
    'a',
    'an',
    'to',
    'into',
    'as',
    'my',
    'this',
    'it',
    '的',
    '把',
  ].join('|'),
  'gi',
);

export function textHasDocumentFormat(text: string): boolean {
  return DOCUMENT_FORMAT_RE.test(text);
}

export function textHasResearch(text: string): boolean {
  return RESEARCH_RE.test(text);
}

export function textHasRestyle(text: string): boolean {
  return RESTYLE_RE.test(text);
}

export function textHasAspect(text: string): boolean {
  return ASPECT_RE.test(text);
}

export function textHasImageFormat(text: string): boolean {
  return IMAGE_FORMAT_RE.test(text);
}

export function textHasCropConvertSignal(text: string): boolean {
  return (
    CROP_CONVERT_RE.test(text) ||
    textHasAspect(text) ||
    textHasImageFormat(text)
  );
}

export function detectAspectToken(text: string): string | null {
  const m = text.match(ASPECT_RE);
  if (!m) return null;
  return m[0].replace(/[：\/]/g, ':').replace(/\s+/g, '');
}

export function detectImageFormatToken(text: string): 'jpeg' | 'png' | 'webp' | null {
  const m = text.match(IMAGE_FORMAT_RE);
  if (!m) return null;
  const raw = m[0].toLowerCase();
  if (raw === 'jpg' || raw === 'jpeg') return 'jpeg';
  if (raw === 'png') return 'png';
  if (raw === 'webp') return 'webp';
  return null;
}

export function detectDocumentFormatToken(text: string): 'pdf' | 'docx' | 'pptx' | 'xlsx' | null {
  const t = text.toLowerCase();
  if (/\bpdf\b/.test(t)) return 'pdf';
  if (/\bdocx\b/.test(t) || /\bword\b/.test(t)) return 'docx';
  if (/\bpptx\b/.test(t) || /\bpowerpoint\b/.test(t)) return 'pptx';
  if (/\bxlsx\b/.test(t) || /\bexcel\b/.test(t)) return 'xlsx';
  return null;
}

/** First-sentence family tokens only — not a real topic. */
export function isFamilyPlaceholderTopic(text: string): boolean {
  const leftover = text
    .replace(PLACEHOLDER_STRIP_RE, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  if (!leftover) return true;
  const compact = leftover.replace(/\s+/g, '');
  return compact.length < 4;
}

export function isIllustrationFlagOnly(style: string | null | undefined): boolean {
  const s = (style ?? '').trim();
  if (!s) return false;
  return /^(含插[圖图]|with\s+illustrations?|illustrated|圖文並茂|图文并茂)$/i.test(s);
}

function wantsDocumentFromText(text: string): boolean {
  if (textHasDocumentFormat(text)) return true;
  return DOCUMENT_NOUN_RE.test(text) && MAKE_DOCUMENT_RE.test(text);
}

/** Creative T2I wallpaper — not an illustrated document. */
function wantsWallpaperStillFromText(text: string): boolean {
  return /壁紙|壁纸|wallpaper/i.test(text) && !/\bpdf\b|\bdocx\b|報告|报告|研究|research/i.test(text);
}

function wantsVideoFromText(text: string): boolean {
  return (
    /short\s+video|image\s*[- ]?to\s*[- ]?video|\bi2v\b|短影片|短视频|圖片轉動|图片转动|做成.*影片|做成.*视频/i.test(
      text,
    ) && !/\bpdf\b|\bdocx\b|報告|报告/i.test(text)
  );
}

function wantsCropConvertFromText(text: string, assets: AssetHint): boolean {
  if (textHasRestyle(text) || wantsVideoFromText(text)) return false;
  const imageContext = IMAGE_NOUN_RE.test(text) || Boolean(assets.ready_image);
  if (!imageContext) return false;
  return textHasAspect(text) || textHasImageFormat(text) || CROP_CONVERT_RE.test(text);
}

function pushDeliverable(list: string[], id: string): string[] {
  const next = [...list];
  if (!next.includes(id)) next.push(id);
  return next;
}

/**
 * Infer and OR-lock family signals from the latest user utterance + filled slots.
 */
export function lockGoalsFromText(
  brief: SessionBrief,
  userText: string,
  assets: AssetHint = {},
): SessionBrief {
  const text = userText.trim();
  const blob = [
    text,
    brief.deliverable,
    brief.content_topic,
    brief.style_media,
    brief.scale,
    brief.constraints.format,
    brief.constraints.aspect,
    ...brief.deliverables,
  ]
    .filter(Boolean)
    .join(' ');

  const negateDoc = NEGATE_DOCUMENT_RE.test(text);
  const negateResearch = NEGATE_RESEARCH_RE.test(text);

  const goals = { ...brief.goals };
  let deliverable = brief.deliverable;
  let deliverables = [...brief.deliverables];
  const constraints: BriefConstraints = { ...brief.constraints };

  if (!negateResearch && (textHasResearch(text) || textHasResearch(blob))) {
    goals.research = true;
    goals.text = true;
  }
  if (negateResearch) {
    goals.research = false;
  }

  if (!negateDoc && wantsDocumentFromText(text)) {
    goals.document = true;
    goals.text = true;
    const fmt = detectDocumentFormatToken(text) ?? 'pdf';
    deliverable = deliverable && ['pdf', 'docx', 'pptx', 'xlsx'].includes(deliverable)
      ? deliverable
      : fmt;
    deliverables = pushDeliverable(deliverables, fmt);
    if (!constraints.format || /^(md|markdown|text)$/i.test(constraints.format)) {
      constraints.format = fmt;
    }
  }
  if (negateDoc) {
    goals.document = false;
    deliverables = deliverables.filter((d) => d !== 'pdf' && d !== 'docx');
    if ((constraints.format ?? '').toLowerCase() === 'pdf') {
      constraints.format = null;
    }
  }

  if (wantsWallpaperStillFromText(text) && !goals.document) {
    goals.image = true;
    goals.document = false;
    deliverable = 'image';
    deliverables = pushDeliverable(
      deliverables.filter((d) => d !== 'pdf' && d !== 'docx'),
      'image',
    );
  }

  if (wantsVideoFromText(text) && !goals.document) {
    goals.video = true;
    deliverable = 'video';
    deliverables = pushDeliverable(
      deliverables.filter((d) => d !== 'pdf' && d !== 'docx'),
      'video',
    );
  }

  if (wantsCropConvertFromText(text, assets)) {
    goals.transform = true;
    goals.image = true;
    deliverable = deliverable ?? 'image';
    deliverables = pushDeliverable(deliverables, 'image');
    const aspect = detectAspectToken(text);
    const imageFmt = detectImageFormatToken(text);
    if (aspect && !constraints.aspect) constraints.aspect = aspect;
    if (imageFmt && !constraints.format) constraints.format = imageFmt;
  }

  let content_topic = brief.content_topic;
  if (content_topic && isFamilyPlaceholderTopic(content_topic)) {
    content_topic = null;
  }

  return {
    ...brief,
    deliverable,
    deliverables,
    goals,
    constraints,
    content_topic,
    style_media:
      wantsWallpaperStillFromText(text) && !goals.document
        ? brief.style_media || '壁紙／靜幀'
        : brief.style_media,
  };
}
