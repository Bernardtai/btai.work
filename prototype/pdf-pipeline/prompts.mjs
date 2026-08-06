/** btai.work design tokens — see plan/design-reference.md */
export const BTAi_PALETTE = {
  bg: '#1a1f2e',
  bgElevated: '#242b3d',
  bgInset: '#12151f',
  text: '#e8ecf4',
  textMuted: '#8b95a8',
  accent: '#6ec8e8',
  accentHover: '#8ed8f0',
  border: '#3d4663',
  borderStrong: '#5a6a8a',
  success: '#6ee7a8',
};

const STYLE_GUIDE = `
Visual style — modern flat editorial illustration:
- Simple modern flat design: clean geometric shapes, generous whitespace, subtle depth via layering (not 3D)
- Background: creamy white #FAF8F5 (warm off-white canvas — fill the entire frame)
- Limited palette (use ONLY these hex colors): creamy white #FAF8F5, accent ${BTAi_PALETTE.accent}, muted ${BTAi_PALETTE.textMuted}, dark ink ${BTAi_PALETTE.bg}, border ${BTAi_PALETTE.border}, elevated ${BTAi_PALETTE.bgElevated}
- Cool blue-gray tones with ice-blue accent highlights; calm, professional, editorial
- Conceptual illustration only — communicate ideas through silhouettes, objects, abstract shapes
- No photorealism, no 3D renders, no gradients-heavy hero art, no cluttered backgrounds
- Landscape 16:9 composition, centered subject, safe margins for PDF layout
`;

const NO_TEXT_RULES = `
CRITICAL — zero text in image:
- No letters, words, numbers, labels, captions, titles, signs, speech bubbles
- No watermarks, logos, brand marks, UI chrome, or readable symbols
- No pseudo-text blocks or decorative typography shapes
- No CJK characters, no Latin alphabet, no icons that resemble letters
`;

const NEGATIVE_CONSTRAINTS = `
NEGATIVE CONSTRAINTS (strictly forbidden in output):
- NO brand names, NO company names, NO product names, NO domain names (e.g. btai.work)
- NO logos, NO watermarks, NO signatures, NO stamps, NO copyright marks
- NO text overlays, NO subtitles, NO tags, NO badges with readable content
- NO UI mockups with readable interface text
- Pure concept art / conceptual illustration ONLY — visual storytelling through shapes and color
`;

const WRITER_PROMPT = `You are the Writer Worker for btai.work's Structured PDF Studio crew.

Given user text or markdown input, produce a structured document outline in Markdown:
- One H1 title (#) only; optional subtitle as plain text line under title (do NOT use ## for subtitle)
- 5–7 sections with headings (##), each with 3–5 paragraphs (longer, richer prose than a brief)
- Each section: substantive paragraphs suitable for conceptual illustration
- Use concise, publishable prose; match the user's language (zh-TW, zh-CN, or en)
- Output ONLY valid Markdown; no commentary outside the document
- Use full-width punctuation appropriate to the user's locale (繁體中文請用全形標點)`;

/** Structure-only enhancer — preserve user prose verbatim; add headings only. */
const WRITER_PROMPT_STRUCTURE_ONLY = `You are the Structure Enhancer for btai.work's Structured PDF Studio crew.

Given user text or markdown input, produce a structured document outline in Markdown WITHOUT rewriting any prose:
- One H1 title (#) only; optional subtitle as plain text line under title (do NOT use ## for subtitle)
- Split content into logical ## sections using the user's EXISTING sentences and paragraphs
- CRITICAL: body text must be copied verbatim from the input — do NOT paraphrase, expand, shorten, or add new sentences
- You may ONLY add ## section headings and organize existing paragraphs under them
- If input already has ## headings, preserve them and their body text exactly
- Match the user's language (zh-TW, zh-CN, or en); preserve all punctuation as written
- Output ONLY valid Markdown; no commentary outside the document`;

/** Token-optimized writer prompt — 2 sections, short paragraphs (short-2p mode). */
const WRITER_PROMPT_SHORT = `Writer for btai.work PDF Studio. Output Markdown only:
- One # title; optional subtitle as plain text (not ##)
- Exactly 2 ## sections, each 1–2 short paragraphs (≤120 words/section)
- Match user language; 繁體中文用全形標點
- No commentary outside the document`;

const GRAPHIC_PROMPT_PREFIX = `Create a PURE VISUAL conceptual illustration for the following section — illustration only, absolutely NO text.

${NO_TEXT_RULES}

${NEGATIVE_CONSTRAINTS}

${STYLE_GUIDE}

Section text (for mood/subject only — do NOT render this text in the image):
`;

const CONTENT_ILLUS_PROMPT_PREFIX = `Create a PURE VISUAL editorial illustration for document body — conceptual art, absolutely NO text.

${NO_TEXT_RULES}

${NEGATIVE_CONSTRAINTS}

${STYLE_GUIDE}

Theme (mood only — do NOT render text):
`;

const COVER_PROMPT_PREFIX = `Create a PURE VISUAL cover illustration for a document — conceptual hero art, absolutely NO text.

${NO_TEXT_RULES}

${NEGATIVE_CONSTRAINTS}

${STYLE_GUIDE}

Cover theme (visual mood only — do NOT render title or any words):
`;

export {
  WRITER_PROMPT,
  WRITER_PROMPT_STRUCTURE_ONLY,
  WRITER_PROMPT_SHORT,
  GRAPHIC_PROMPT_PREFIX,
  CONTENT_ILLUS_PROMPT_PREFIX,
  COVER_PROMPT_PREFIX,
  STYLE_GUIDE,
  NO_TEXT_RULES,
  NEGATIVE_CONSTRAINTS,
};
