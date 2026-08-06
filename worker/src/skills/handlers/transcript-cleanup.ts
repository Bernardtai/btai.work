import type { SkillHandler, SkillRunOutcome } from '../types';
import { normalizeText } from './text-normalize';

/**
 * User-uploaded transcript / SRT / VTT → cleaned markdown.
 * Deterministic only (MVP). Optional AI polish is a later Provider step — not here.
 */
export function cleanupTranscript(
  raw: string,
  config: {
    input_format?: string;
    drop_timestamps?: boolean;
    drop_speaker_labels?: boolean;
    merge_short_lines?: boolean;
  },
): string {
  const format = detectFormat(raw, config.input_format ?? 'auto');
  let body: string;

  if (format === 'srt' || format === 'vtt') {
    body = cuesToParagraphs(parseSubtitleCues(raw, format), {
      drop_timestamps: config.drop_timestamps !== false,
      drop_speaker_labels: config.drop_speaker_labels === true,
      merge_short_lines: config.merge_short_lines !== false,
    });
  } else {
    body = cleanupPlainTranscript(raw, {
      drop_timestamps: config.drop_timestamps !== false,
      drop_speaker_labels: config.drop_speaker_labels === true,
      merge_short_lines: config.merge_short_lines !== false,
    });
  }

  // Reuse text normalizer for whitespace / heading hygiene (still non-creative).
  return normalizeText(body, {
    strip_frontmatter: true,
    collapse_blank_lines: true,
    trim_trailing_whitespace: true,
    normalize_headings: true,
  });
}

function detectFormat(raw: string, hint: string): 'srt' | 'vtt' | 'text' {
  if (hint === 'srt' || hint === 'vtt' || hint === 'text') return hint;
  const head = raw.slice(0, 200).trimStart();
  if (/^WEBVTT\b/i.test(head)) return 'vtt';
  if (/^\d+\s*\n\d{2}:\d{2}:\d{2}[,.]\d{3}\s*-->/m.test(raw) || /^\d{2}:\d{2}:\d{2}[,.]\d{3}\s*-->/m.test(raw)) {
    return 'srt';
  }
  return 'text';
}

interface Cue {
  start?: string;
  end?: string;
  text: string;
}

function parseSubtitleCues(raw: string, format: 'srt' | 'vtt'): Cue[] {
  let text = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (format === 'vtt') {
    text = text.replace(/^WEBVTT[^\n]*\n+/i, '');
    // Drop NOTE / STYLE blocks lightly.
    text = text.replace(/^NOTE[\s\S]*?(?=\n\n|\n\d|\n[\d:]|\n$)/gm, '');
  }

  const blocks = text.split(/\n{2,}/);
  const cues: Cue[] = [];

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trimEnd()).filter((l) => l.length > 0);
    if (lines.length === 0) continue;

    let idx = 0;
    // Optional numeric index (SRT).
    if (/^\d+$/.test(lines[0]!)) idx = 1;
    if (idx >= lines.length) continue;

    const timing = lines[idx]!;
    const timingMatch =
      /(\d{2}:\d{2}:\d{2}[,.]\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}[,.]\d{3})/.exec(timing);
    if (timingMatch) {
      idx += 1;
      const body = lines.slice(idx).join('\n');
      if (body.trim()) {
        cues.push({
          start: timingMatch[1],
          end: timingMatch[2],
          text: body,
        });
      }
      continue;
    }

    // No timing line — treat remaining as text cue.
    const body = lines.slice(idx === 1 ? 0 : 0).join('\n');
    if (body.trim() && !/-->/.test(body)) {
      cues.push({ text: body });
    }
  }

  return cues;
}

function cuesToParagraphs(
  cues: Cue[],
  opts: {
    drop_timestamps: boolean;
    drop_speaker_labels: boolean;
    merge_short_lines: boolean;
  },
): string {
  const parts: string[] = [];
  for (const cue of cues) {
    let t = cue.text.replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim();
    if (opts.drop_speaker_labels) {
      t = t.replace(/^[A-Za-z0-9_\u4e00-\u9fff]{1,40}:\s+/, '');
    }
    if (!opts.drop_timestamps && cue.start && cue.end) {
      parts.push(`**[${cue.start} → ${cue.end}]** ${t}`);
    } else {
      parts.push(t);
    }
  }

  if (!opts.merge_short_lines) {
    return parts.join('\n\n');
  }

  // Merge consecutive short fragments into paragraphs (~sentence-ish).
  const paras: string[] = [];
  let buf = '';
  for (const p of parts) {
    if (!buf) {
      buf = p;
      continue;
    }
    if (buf.length < 80 && !/[.!?…。！？]$/.test(buf)) {
      buf = `${buf} ${p}`;
    } else {
      paras.push(buf);
      buf = p;
    }
  }
  if (buf) paras.push(buf);
  return paras.join('\n\n');
}

function cleanupPlainTranscript(
  raw: string,
  opts: {
    drop_timestamps: boolean;
    drop_speaker_labels: boolean;
    merge_short_lines: boolean;
  },
): string {
  let text = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  if (opts.drop_timestamps) {
    text = text.replace(
      /\[?\d{1,2}:\d{2}(?::\d{2})?(?:[,.]\d{1,3})?(?:\s*[–—\-→]+\s*\d{1,2}:\d{2}(?::\d{2})?(?:[,.]\d{1,3})?)?\]?\s*/g,
      '',
    );
  }

  const lines = text.split('\n').map((l) => l.trimEnd());
  const cleaned: string[] = [];
  for (let line of lines) {
    if (opts.drop_speaker_labels) {
      line = line.replace(/^[A-Za-z0-9_\u4e00-\u9fff]{1,40}:\s+/, '');
    }
    cleaned.push(line);
  }

  if (!opts.merge_short_lines) {
    return cleaned.join('\n');
  }

  return cuesToParagraphs(
    cleaned.filter((l) => l.trim()).map((text) => ({ text })),
    { ...opts, drop_timestamps: true },
  );
}

export const transcriptCleanupHandler: SkillHandler = {
  skill_id: 'skill.transcript.cleanup',
  runtime: 'worker',
  default_credits: 2,
  async run(ctx): Promise<SkillRunOutcome> {
    const credits = ctx.flat_credits ?? this.default_credits;
    const raw =
      typeof ctx.input.transcript === 'string'
        ? ctx.input.transcript
        : typeof ctx.input.text === 'string'
          ? ctx.input.text
          : typeof ctx.input.markdown === 'string'
            ? ctx.input.markdown
            : null;

    if (raw == null) {
      return {
        ok: false,
        skill_id: this.skill_id,
        code: 'invalid_input',
        message: 'input.transcript, input.text, or input.markdown (string) is required',
      };
    }

    if (raw.length > 1_000_000) {
      return {
        ok: false,
        skill_id: this.skill_id,
        code: 'invalid_input',
        message: 'input transcript exceeds 1M characters',
      };
    }

    const cleaned = cleanupTranscript(raw, {
      input_format: String(ctx.config.input_format ?? 'auto'),
      drop_timestamps: ctx.config.drop_timestamps !== false,
      drop_speaker_labels: ctx.config.drop_speaker_labels === true,
      merge_short_lines: ctx.config.merge_short_lines !== false,
    });

    return {
      ok: true,
      skill_id: this.skill_id,
      runtime_status: 'ready',
      artifact: {
        text: cleaned,
        mime: 'text/markdown',
        meta: {
          input_chars: raw.length,
          output_chars: cleaned.length,
          ai_polish: false,
        },
      },
      usage: {
        credits,
        unit: 'job',
        unit_count: 1,
        skill_id: this.skill_id,
      },
      warnings:
        ctx.config.ai_polish === true
          ? ['ai_polish requested but not implemented in MVP; deterministic cleanup only']
          : [],
      config: ctx.config,
    };
  },
};
