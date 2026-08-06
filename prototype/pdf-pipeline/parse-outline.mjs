/**
 * PROTOTYPE — parse writer outline.md into sections
 */
export function parseOutline(markdown) {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  let title = 'Untitled';
  let subtitle = '';
  const sections = [];
  let current = null;

  for (const line of lines) {
    if (line.startsWith('# ')) {
      title = line.slice(2).trim();
      continue;
    }
    if (line.startsWith('## ')) {
      if (current) sections.push(current);
      current = { heading: line.slice(3).trim(), body: [] };
      continue;
    }
    if (line.startsWith('> ') && !subtitle) {
      subtitle = line.slice(2).trim();
      continue;
    }
    if (current && line.trim()) current.body.push(line.trim());
  }
  if (current) sections.push(current);

  // Writer sometimes emits a lone ## line as subtitle; fold into subtitle, not a section.
  const normalized = [];
  for (const s of sections) {
    const text = s.body.join('\n\n');
    if (!text && !subtitle && normalized.length === 0) {
      subtitle = s.heading;
      continue;
    }
    normalized.push({ ...s, text });
  }

  return {
    title,
    subtitle,
    sections: normalized,
  };
}

export function validateOutline(parsed) {
  const issues = [];
  if (!parsed.title) issues.push('missing title');
  if (parsed.sections.length < 2) issues.push('fewer than 2 sections');
  for (const s of parsed.sections) {
    if (!s.text || s.text.length < 20) issues.push(`section "${s.heading}" too short`);
  }
  return { ok: issues.length === 0, issues };
}

/** Short-2p mode: exactly 2 sections, compact prose. */
export function validateOutlineShort(parsed) {
  const issues = [];
  if (!parsed.title) issues.push('missing title');
  if (parsed.sections.length !== 2) issues.push(`expected 2 sections, got ${parsed.sections.length}`);
  for (const s of parsed.sections) {
    if (!s.text || s.text.length < 15) issues.push(`section "${s.heading}" too short`);
  }
  return { ok: issues.length === 0, issues };
}
