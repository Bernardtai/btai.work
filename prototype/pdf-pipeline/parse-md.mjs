/**
 * PROTOTYPE — parse markdown / plain text into structured outline.
 * Preserves original prose verbatim (structure-only; no rewriting).
 */

function joinLines(lines) {
  const paragraphs = [];
  let current = [];
  for (const line of lines) {
    if (line.trim() === '') {
      if (current.length) {
        paragraphs.push(current.join('\n'));
        current = [];
      }
    } else {
      current.push(line);
    }
  }
  if (current.length) paragraphs.push(current.join('\n'));
  return paragraphs.join('\n\n');
}

function finalizeSection(current) {
  return {
    heading: current.heading.trim(),
    text: joinLines(current.lines),
    lines: current.lines,
  };
}

function countChars(text) {
  return text.replace(/\s/g, '').length;
}

/**
 * @param {string} input — user markdown or plain text
 * @returns {{ title: string, subtitle: string, sections: { heading: string, text: string }[], totalChars: number, sourceText: string }}
 */
export function parseMarkdown(input) {
  const sourceText = input.replace(/\r\n/g, '\n');
  const lines = sourceText.split('\n');

  let title = '';
  let subtitle = '';
  const sections = [];
  let current = null;
  let preSectionLines = [];

  for (const line of lines) {
    if (line.startsWith('# ')) {
      title = line.slice(2);
      continue;
    }
    if (line.startsWith('## ')) {
      if (current) {
        sections.push(finalizeSection(current));
      } else if (preSectionLines.length > 0) {
        const preText = joinLines(preSectionLines);
        if (preText.trim()) {
          sections.push({ heading: '', text: preText, lines: [...preSectionLines] });
        }
        preSectionLines = [];
      }
      current = { heading: line.slice(3), lines: [] };
      continue;
    }
    if (line.startsWith('> ') && !subtitle && !current) {
      subtitle = line.slice(2);
      continue;
    }

    if (current) {
      current.lines.push(line);
    } else {
      preSectionLines.push(line);
    }
  }

  if (current) {
    sections.push(finalizeSection(current));
  } else if (preSectionLines.length > 0) {
    const preText = joinLines(preSectionLines);
    if (!title && preText.trim()) {
      const firstLine = preText.split('\n')[0].trim();
      title = firstLine.length <= 40 ? firstLine : 'Untitled';
      sections.push({ heading: '內容', text: preText, lines: preSectionLines });
    } else if (preText.trim()) {
      sections.push({ heading: '', text: preText, lines: preSectionLines });
    }
  }

  if (!title) title = 'Untitled';

  const normalized = sections.filter((s) => s.text.trim().length > 0 || s.heading.trim());

  return {
    title: title.trim(),
    subtitle: subtitle.trim(),
    sections: normalized.map(({ heading, text }) => ({ heading, text })),
    totalChars: countChars(sourceText),
    sourceText,
  };
}

/**
 * Dynamic illustration count from content length and section count.
 * @returns {{ contentIllusCount: number, totalImages: number, coverCount: number }}
 */
export function computeIllustrationCount(parsed) {
  const sections = Math.max(parsed.sections.length, 1);
  const { totalChars } = parsed;

  let contentIllus;
  if (totalChars < 500) {
    contentIllus = 1;
  } else if (totalChars < 2000) {
    contentIllus = Math.min(2, sections);
  } else {
    contentIllus = Math.min(4, Math.ceil(sections / 2));
  }

  return {
    contentIllusCount: contentIllus,
    totalImages: 1 + contentIllus,
    coverCount: 1,
  };
}

/** Evenly distribute content illustrations across section indices. */
export function distributeIllustrations(sectionCount, illusCount) {
  if (illusCount <= 0 || sectionCount <= 0) return [];
  if (illusCount >= sectionCount) {
    return Array.from({ length: sectionCount }, (_, i) => i);
  }
  const indices = [];
  for (let i = 0; i < illusCount; i++) {
    indices.push(Math.floor((i * sectionCount) / illusCount));
  }
  return indices;
}

export function toOutlineMarkdown(parsed) {
  let md = `# ${parsed.title}\n`;
  if (parsed.subtitle) md += `\n${parsed.subtitle}\n`;
  for (const s of parsed.sections) {
    if (s.heading) md += `\n## ${s.heading}\n\n`;
    else if (parsed.sections.length > 1) md += '\n';
    md += `${s.text}\n`;
  }
  return md.trim();
}

function normalizeForCompare(text) {
  return text
    .replace(/\s+/g, '')
    .replace(/[#*`>_\-]/g, '');
}

function extractProse(md) {
  return md
    .split('\n')
    .filter((line) => !line.startsWith('#') && !line.startsWith('> '))
    .join('\n')
    .trim();
}

function extractKeySentences(text) {
  return text
    .split(/[。！？.!?；;]/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 8);
}

function simpleHash(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (Math.imul(31, h) + str.charCodeAt(i)) | 0;
  }
  return (h >>> 0).toString(16);
}

/**
 * Verify parsed output preserves source prose (no rewriting).
 */
export function verifyContentPreserved(sourceText, parsed) {
  const sourceProse = extractProse(sourceText);
  const outputProse = parsed.sections.map((s) => s.text).join('\n\n');

  const normSource = normalizeForCompare(sourceProse);
  const normOutput = normalizeForCompare(outputProse);

  const keySentences = extractKeySentences(normSource);
  const missing = keySentences.filter((s) => !normOutput.includes(s));

  const charRatio = normSource.length ? normOutput.length / normSource.length : 1;

  return {
    ok: missing.length === 0 && charRatio >= 0.95,
    preserveContent: true,
    sourceChars: normSource.length,
    outputChars: normOutput.length,
    charRatio: Math.round(charRatio * 1000) / 1000,
    keySentencesChecked: keySentences.length,
    missingSentences: missing.slice(0, 5),
    hashSource: simpleHash(normSource),
    hashOutput: simpleHash(normOutput),
  };
}

export function validateOutlinePreserve(parsed) {
  const issues = [];
  if (!parsed.title) issues.push('missing title');
  if (parsed.sections.length < 1) issues.push('no sections');
  for (const s of parsed.sections) {
    if (!s.text || s.text.length < 5) {
      issues.push(`section "${s.heading || '(intro)'}" too short`);
    }
  }
  return { ok: issues.length === 0, issues };
}
