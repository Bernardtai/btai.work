/**
 * Detect reply language from the user's latest message.
 * Primary signal for planner content (question / recommendation / option labels).
 */
export type PlannerContentLocale = 'zh-CN' | 'zh-TW' | 'en';

const SIMP_MARKERS =
  /[这为个国发长门东车来时说对过会学经见书马风龙启关从众应当样后开帮]/g;
const TRAD_MARKERS =
  /[這為個國發長門東車來時說對過會學經見書馬風龍啟關從眾應當樣後開幫]/g;

export function detectPlannerContentLocale(text: string): PlannerContentLocale {
  const trimmed = text.trim();
  if (!trimmed || !/[\u4e00-\u9fff]/.test(trimmed)) return 'en';

  const simp = trimmed.match(SIMP_MARKERS)?.length ?? 0;
  const trad = trimmed.match(TRAD_MARKERS)?.length ?? 0;
  if (trad > simp) return 'zh-TW';
  return 'zh-CN';
}

/** Injected into planner system prompts — follow the user's latest message language. */
export function plannerLanguageInstruction(): string {
  return [
    'LANGUAGE (critical):',
    '- Detect the language of the user\'s LATEST message (zh-CN Simplified Chinese, zh-TW Traditional Chinese, en, etc.).',
    '- Write question, recommendation, summary, title, prompts, and EVERY option label in that SAME language.',
    '- If the user writes 简体中文, all option labels MUST be 简体中文 — never English pills for a Chinese message.',
    '- If the user writes 繁體中文, use 繁體中文. If English, use English.',
    '- Do not mix languages within one reply. UI chrome is separate; your JSON content must match the user.',
  ].join('\n');
}

type ClarificationCopy = {
  question: string;
  recommendation: string;
  options: Array<{ id: string; label: string }>;
  message?: string;
};

const OUTPUT_CLARIFY: Record<PlannerContentLocale, ClarificationCopy> = {
  en: {
    question: 'What kind of output do you need?',
    recommendation: 'A text report is the safest starting point.',
    options: [
      { id: 'video', label: 'Short video' },
      { id: 'pdf', label: 'Illustrated PDF' },
      { id: 'text', label: 'Text / research' },
      { id: 'other', label: 'Something else' },
    ],
  },
  'zh-CN': {
    question: '你需要什么样的产出？',
    recommendation: '如果不确定，从文字报告开始最稳妥。',
    options: [
      { id: 'video', label: '短视频' },
      { id: 'pdf', label: '图文 PDF' },
      { id: 'text', label: '文字 / 调研' },
      { id: 'other', label: '其他' },
    ],
  },
  'zh-TW': {
    question: '你需要什麼樣的產出？',
    recommendation: '如果不確定，從文字報告開始最穩妥。',
    options: [
      { id: 'video', label: '短影片' },
      { id: 'pdf', label: '圖文 PDF' },
      { id: 'text', label: '文字／研究' },
      { id: 'other', label: '其他' },
    ],
  },
};

const DRAFT_CLARIFY: Record<PlannerContentLocale, ClarificationCopy> = {
  en: {
    question: 'What output should the crew produce?',
    recommendation: 'Start with a text report if you are unsure — we can add media later.',
    message: 'Need a bit more detail before drafting a crew.',
    options: [
      { id: 'text', label: 'Text / markdown report' },
      { id: 'pdf', label: 'Illustrated PDF' },
      { id: 'video', label: 'Short video' },
      { id: 'other', label: 'Something else' },
    ],
  },
  'zh-CN': {
    question: '这个 Crew 应该产出什么？',
    recommendation: '不确定时先从文字报告开始，之后再补多媒体。',
    message: '起草 Crew 前还需要多一点细节。',
    options: [
      { id: 'text', label: '文字 / Markdown 报告' },
      { id: 'pdf', label: '图文 PDF' },
      { id: 'video', label: '短视频' },
      { id: 'other', label: '其他' },
    ],
  },
  'zh-TW': {
    question: '這個 Crew 應該產出什麼？',
    recommendation: '不確定時先從文字報告開始，之後再補多媒體。',
    message: '起草 Crew 前還需要多一點細節。',
    options: [
      { id: 'text', label: '文字／Markdown 報告' },
      { id: 'pdf', label: '圖文 PDF' },
      { id: 'video', label: '短影片' },
      { id: 'other', label: '其他' },
    ],
  },
};

const READY_SUMMARY: Record<PlannerContentLocale, string> = {
  en: 'I have enough to draft a private My Crew from runtime-ready workers for this request.',
  'zh-CN': '信息已足够，我可以从可用 Workers 为你起草一个私有 My Crew。',
  'zh-TW': '資訊已足夠，我可以從可用 Workers 為你起草一個私有 My Crew。',
};

const READY_SUMMARY_GENERIC: Record<PlannerContentLocale, string> = {
  en: 'I have enough to draft a custom My Crew from this chat. Tap Build Crew when you are ready.',
  'zh-CN': '信息已足够，我可以根据这次对话起草自定义 My Crew。点「建立 Crew」后再起草。',
  'zh-TW': '資訊已足夠，我可以根據這次對話起草自訂 My Crew。點「建立 Crew」後再起草。',
};

export function localizedOutputClarification(
  locale: PlannerContentLocale,
): ClarificationCopy {
  return OUTPUT_CLARIFY[locale];
}

export function localizedDraftClarification(
  locale: PlannerContentLocale,
): ClarificationCopy {
  return DRAFT_CLARIFY[locale];
}

export function localizedReadySummary(
  locale: PlannerContentLocale,
  variant: 'specific' | 'generic' = 'specific',
): string {
  return variant === 'generic' ? READY_SUMMARY_GENERIC[locale] : READY_SUMMARY[locale];
}

export function localeFromUserText(userText: string): PlannerContentLocale {
  return detectPlannerContentLocale(userText);
}

/**
 * Resolve Grill/planner locale from several texts.
 * Walks parts in order (latest first). A clear trad>simp or simp>trad wins.
 * Unmarked CJK (no marker majority) skips to the next part — so a short
 * choice label like 「文獻整理」does not flip a zh-TW session to zh-CN.
 */
export function resolvePlannerContentLocale(
  parts: Array<string | null | undefined>,
  fallback?: PlannerContentLocale,
): PlannerContentLocale {
  let sawCjk = false;
  let sawEn = false;
  for (const raw of parts) {
    const trimmed = (raw ?? '').trim();
    if (!trimmed) continue;
    if (!/[\u4e00-\u9fff]/.test(trimmed)) {
      sawEn = true;
      continue;
    }
    sawCjk = true;
    const simp = trimmed.match(SIMP_MARKERS)?.length ?? 0;
    const trad = trimmed.match(TRAD_MARKERS)?.length ?? 0;
    if (trad > simp) return 'zh-TW';
    if (simp > trad) return 'zh-CN';
  }
  if (sawCjk && (fallback === 'zh-TW' || fallback === 'zh-CN')) return fallback;
  if (!sawCjk && sawEn) return 'en';
  return fallback ?? 'zh-CN';
}
