import type { SkillHandler, SkillRunOutcome } from '../types';
import { fitPngBytes, isPng, type FitMode } from './png-fit';

function asBytes(value: unknown): Uint8Array | null {
  if (value instanceof Uint8Array && value.byteLength > 0) return value;
  if (value instanceof ArrayBuffer && value.byteLength > 0) return new Uint8Array(value);
  if (typeof value === 'string' && value.trim()) {
    // data URL or raw base64
    const raw = value.includes(',') ? value.split(',').pop()! : value;
    try {
      const bin = atob(raw);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    } catch {
      return null;
    }
  }
  return null;
}

function pickImageBytes(input: Record<string, unknown>): Uint8Array | null {
  return (
    asBytes(input.image_bytes) ??
    asBytes(input.bytes) ??
    asBytes(input.png_bytes) ??
    asBytes(input.image_base64) ??
    null
  );
}

export const imageConvertHandler: SkillHandler = {
  skill_id: 'skill.image.convert',
  runtime: 'worker',
  default_credits: 2,
  async run(ctx): Promise<SkillRunOutcome> {
    const credits = ctx.flat_credits ?? this.default_credits;
    const format = String(ctx.config.output_format ?? 'png').toLowerCase();
    if (format !== 'png') {
      return {
        ok: false,
        skill_id: this.skill_id,
        code: 'unsupported_config',
        message: `MVP image.convert runtime supports png output only; got ${format}`,
        details: { output_format: format },
      };
    }

    const bytes = pickImageBytes(ctx.input);
    if (!bytes) {
      return {
        ok: false,
        skill_id: this.skill_id,
        code: 'invalid_input',
        message: 'image.convert requires image_bytes (PNG).',
      };
    }
    if (!isPng(bytes)) {
      return {
        ok: false,
        skill_id: this.skill_id,
        code: 'unsupported_config',
        message: 'MVP image.convert supports PNG input only (JPEG/WebP fit → re-T2I recovery).',
      };
    }

    const fitModeRaw = String(ctx.config.fit_mode ?? 'contain');
    const fitMode = (['contain', 'cover', 'stretch', 'none'].includes(fitModeRaw)
      ? fitModeRaw
      : 'contain') as FitMode;
    const aspectRatio =
      typeof ctx.config.aspect_ratio === 'string' ? ctx.config.aspect_ratio : 'original';
    const maxWidth =
      typeof ctx.config.max_width === 'number' ? ctx.config.max_width : null;
    const maxHeight =
      typeof ctx.config.max_height === 'number' ? ctx.config.max_height : null;
    const targetWidth =
      typeof ctx.config.target_width === 'number' ? ctx.config.target_width : null;
    const targetHeight =
      typeof ctx.config.target_height === 'number' ? ctx.config.target_height : null;

    try {
      const fitted = await fitPngBytes(bytes, {
        aspectRatio,
        maxWidth,
        maxHeight,
        targetWidth,
        targetHeight,
        fitMode,
      });

      return {
        ok: true,
        skill_id: this.skill_id,
        runtime_status: 'ready',
        artifact: {
          mime: 'image/png',
          bytes: fitted.bytes,
          meta: {
            output_format: 'png',
            width: fitted.width,
            height: fitted.height,
            fit_mode: fitMode,
            aspect_ratio: aspectRatio,
            byte_length: fitted.bytes.byteLength,
          },
        },
        usage: {
          credits,
          unit: 'job',
          unit_count: 1,
          skill_id: this.skill_id,
        },
        warnings: [],
        config: {
          output_format: 'png',
          fit_mode: fitMode,
          aspect_ratio: aspectRatio,
          ...(maxWidth != null ? { max_width: maxWidth } : {}),
          ...(maxHeight != null ? { max_height: maxHeight } : {}),
          ...(targetWidth != null ? { target_width: targetWidth } : {}),
          ...(targetHeight != null ? { target_height: targetHeight } : {}),
        },
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        ok: false,
        skill_id: this.skill_id,
        code: 'runtime_unavailable',
        message: `image.convert failed: ${message}`,
      };
    }
  },
};
