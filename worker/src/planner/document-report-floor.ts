/**
 * Short-report floor for compose_document bodies.
 * A stub (title + two thin pages, or chrome / model-name padding) is not up to standard.
 * Page count is an aim (~4 A4); structured sections are the pass gate.
 *
 * Goal 3 (inspect result vs standard) scores the assembler PDF via
 * `evaluateShortReportFloorFromPdf` in assembler-pdf-text.ts — keep this
 * module free of zlib so planner/Grill does not load a PDF inflater.
 */

export const DOCUMENT_REPORT_MAX_OUTPUT_TOKENS = 2560;

export const SHORT_REPORT_FLOOR_LINES = {
  'zh-TW': [
    '短篇研究報告下限：標題、目錄、摘要、至少 3 個正文篇章；每章寫實質段落，不可寫成 stub。',
    '不要用 ---、裝飾線或模型／供應商名稱充篇幅。',
  ],
  'zh-CN': [
    '短篇研究报告下限：标题、目录、摘要、至少 3 个正文篇章；每章写实质段落，不可写成 stub。',
    '不要用 ---、装饰线或模型／供应商名称充篇幅。',
  ],
  en: [
    'Short-report floor: title, table of contents, abstract, and at least 3 body sections with real paragraphs — not a stub.',
    'Do not pad with ---, decorative rules, or model/provider names.',
  ],
} as const;

export const RESEARCH_OUTLINE_FLOOR_LINES = {
  'zh-TW': [
    '產出可供撰寫短篇研究報告的大綱：標題、目錄草案、摘要要點、至少 3 個正文篇章的論點與證據／假設。不要只交 stub。',
  ],
  'zh-CN': [
    '产出可供撰写短篇研究报告的大纲：标题、目录草案、摘要要点、至少 3 个正文篇章的论点与证据／假设。不要只交 stub。',
  ],
  en: [
    'Produce an outline that can support a short research report: title, draft TOC, abstract points, and arguments plus evidence/assumptions for at least 3 body sections. Do not deliver a stub.',
  ],
} as const;

const TOC_RE = /目錄|目次|目录|table of contents|\btoc\b/i;
const ABSTRACT_RE = /摘要|概要|提要|abstract|executive summary/i;
const HEADING_RE = /^\s{0,3}(#{1,3})\s+(.+?)\s*$/;
const CHROME_LINE_RE = /^\s*(?:[-*_]){3,}\s*$/;
const MODEL_LEAK_RE =
  /glm-4|deepseek|openrouter|workers\s*ai|@cf\/|gemini|chatgpt|openai|runware|cloudflare/i;
/** zh-TW / zh-CN chapter markers that survive pdftotext (no markdown #). */
const CJK_SECTION_RE =
  /^(?:[(（]?[一二三四五六七八九十]+[)）]、?|[一二三四五六七八九十]+[、．.]|第[一二三四五六七八九十百千0-9]+[章節部篇])\s*\S/;

export type ShortReportFloorResult = {
  ok: boolean;
  hasTitle: boolean;
  hasToc: boolean;
  hasAbstract: boolean;
  bodySectionCount: number;
  chromePadding: boolean;
  modelLeak: boolean;
  reasons: string[];
};

function headingText(line: string): { level: number; text: string } | null {
  const m = line.match(HEADING_RE);
  if (m) return { level: m[1]!.length, text: m[2]!.trim() };
  const trimmed = line.trim();
  if (trimmed.length > 0 && trimmed.length <= 80 && CJK_SECTION_RE.test(trimmed)) {
    return { level: 2, text: trimmed };
  }
  return null;
}

function isMetaHeading(text: string): boolean {
  return TOC_RE.test(text) || ABSTRACT_RE.test(text);
}

function sectionHasProse(lines: string[]): boolean {
  const prose = lines
    .map((l) => l.trim())
    .filter((l) => l && !HEADING_RE.test(l) && !CHROME_LINE_RE.test(l) && !/^[-*+]\s*$/.test(l));
  const joined = prose.join('');
  return joined.replace(/\s/g, '').length >= 40;
}

export function evaluateShortReportFloor(markdown: string): ShortReportFloorResult {
  const lines = (markdown ?? '').replace(/\r\n/g, '\n').split('\n');
  const headings = lines
    .map((line, index) => {
      const h = headingText(line);
      return h ? { ...h, index } : null;
    })
    .filter((h): h is { level: number; text: string; index: number } => Boolean(h));

  const hasToc = headings.some((h) => TOC_RE.test(h.text)) || TOC_RE.test(markdown);
  const hasAbstract = headings.some((h) => ABSTRACT_RE.test(h.text)) || ABSTRACT_RE.test(markdown);
  const firstLine = lines
    .map((l) => l.trim())
    .find((l) => l && !CHROME_LINE_RE.test(l) && l !== 'btai.work' && !/^#+\s*$/.test(l));
  const hasTitle =
    headings.some((h) => h.level === 1) ||
    headings.length > 0 ||
    Boolean(firstLine && (hasToc || hasAbstract) && firstLine.replace(/^#+\s*/, '').length >= 2);

  const bodyHeadings = headings.filter((h) => h.level >= 2 && !isMetaHeading(h.text));
  let bodySectionCount = 0;
  for (let i = 0; i < bodyHeadings.length; i += 1) {
    const start = bodyHeadings[i]!.index + 1;
    const end = i + 1 < bodyHeadings.length ? bodyHeadings[i + 1]!.index : lines.length;
    if (sectionHasProse(lines.slice(start, end))) bodySectionCount += 1;
  }

  const chromeLines = lines.filter((l) => CHROME_LINE_RE.test(l)).length;
  const chromePadding = chromeLines >= 3;
  const modelLeak = MODEL_LEAK_RE.test(markdown);

  const reasons: string[] = [];
  if (!hasTitle) reasons.push('missing title heading');
  if (!hasToc) reasons.push('missing 目錄 / TOC');
  if (!hasAbstract) reasons.push('missing 摘要 / abstract');
  if (bodySectionCount < 3) reasons.push(`body sections with prose=${bodySectionCount} (need ≥3)`);
  if (chromePadding) reasons.push('chrome padding (--- / decorative rules)');
  if (modelLeak) reasons.push('model or provider leak');

  return {
    ok: reasons.length === 0,
    hasTitle,
    hasToc,
    hasAbstract,
    bodySectionCount,
    chromePadding,
    modelLeak,
    reasons,
  };
}

/** Best-effort page count from a local assembler %PDF. */
export function pdfPageCount(bytes: Uint8Array): number | null {
  const text = new TextDecoder('latin1').decode(bytes);
  const matches = [...text.matchAll(/\/Type\s*\/Pages\b[^>]*\/Count\s+(\d+)/g)];
  if (!matches.length) {
    const fallback = text.match(/\/Count\s+(\d+)/);
    return fallback ? Number(fallback[1]) : null;
  }
  const counts = matches.map((m) => Number(m[1])).filter((n) => Number.isFinite(n) && n > 0);
  return counts.length ? Math.max(...counts) : null;
}
