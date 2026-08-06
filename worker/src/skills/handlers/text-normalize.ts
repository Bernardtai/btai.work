import type { SkillHandler, SkillRunOutcome } from '../types';

/**
 * Deterministic text/markdown cleanup — no creative rewrite.
 * Strips YAML frontmatter, normalizes newlines/whitespace, collapses blank lines,
 * optionally demotes heading levels that skip ranks.
 */
export function normalizeText(
  raw: string,
  config: {
    strip_frontmatter?: boolean;
    collapse_blank_lines?: boolean;
    trim_trailing_whitespace?: boolean;
    normalize_headings?: boolean;
  },
): string {
  let text = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  if (config.strip_frontmatter !== false) {
    text = stripYamlFrontmatter(text);
  }

  const lines = text.split('\n');
  const out: string[] = [];

  for (const line of lines) {
    let next = line;
    if (config.trim_trailing_whitespace !== false) {
      next = next.replace(/[ \t]+$/g, '');
    }
    if (config.normalize_headings !== false) {
      next = normalizeHeadingLine(next);
    }
    out.push(next);
  }

  let joined = out.join('\n');

  if (config.collapse_blank_lines !== false) {
    joined = joined.replace(/\n{3,}/g, '\n\n');
  }

  return joined.replace(/^\n+/, '').replace(/\n+$/, '') + (joined.length ? '\n' : '');
}

function stripYamlFrontmatter(text: string): string {
  if (!text.startsWith('---\n') && text !== '---') return text;
  const end = text.indexOf('\n---\n', 4);
  if (end === -1) {
    // Unclosed frontmatter — leave as-is (strict: do not invent structure).
    return text;
  }
  return text.slice(end + 5);
}

function normalizeHeadingLine(line: string): string {
  const m = /^(#{1,6})(\s*)(.*)$/.exec(line);
  if (!m) return line;
  const hashes = m[1]!;
  const body = m[3] ?? '';
  // No body (bare "###") — leave as-is.
  if (!body.trim()) return line;
  // Ensure single space after hashes; preserve heading text exactly (only trimStart).
  return `${hashes} ${body.trimStart()}`;
}

export const textNormalizeHandler: SkillHandler = {
  skill_id: 'skill.text.normalize',
  runtime: 'worker',
  default_credits: 1,
  async run(ctx): Promise<SkillRunOutcome> {
    const credits = ctx.flat_credits ?? this.default_credits;
    const markdown =
      typeof ctx.input.markdown === 'string'
        ? ctx.input.markdown
        : typeof ctx.input.text === 'string'
          ? ctx.input.text
          : null;

    if (markdown == null) {
      return {
        ok: false,
        skill_id: this.skill_id,
        code: 'invalid_input',
        message: 'input.markdown or input.text (string) is required',
      };
    }

    if (markdown.length > 500_000) {
      return {
        ok: false,
        skill_id: this.skill_id,
        code: 'invalid_input',
        message: 'input text exceeds 500k characters',
      };
    }

    const cleaned = normalizeText(markdown, {
      strip_frontmatter: ctx.config.strip_frontmatter !== false,
      collapse_blank_lines: ctx.config.collapse_blank_lines !== false,
      trim_trailing_whitespace: ctx.config.trim_trailing_whitespace !== false,
      normalize_headings: ctx.config.normalize_headings !== false,
    });

    return {
      ok: true,
      skill_id: this.skill_id,
      runtime_status: 'ready',
      artifact: {
        text: cleaned,
        mime: 'text/markdown',
        meta: {
          input_chars: markdown.length,
          output_chars: cleaned.length,
        },
      },
      usage: {
        credits,
        unit: 'job',
        unit_count: 1,
        skill_id: this.skill_id,
      },
      warnings: [],
      config: ctx.config,
    };
  },
};
