import type { SkillHandler, SkillRunOutcome } from '../types';

/**
 * Audio format convert — needs ffmpeg/Container for real work.
 * Contract + catalog are ready; execute returns honest needs_container.
 */
export const audioConvertHandler: SkillHandler = {
  skill_id: 'skill.audio.convert',
  runtime: 'container',
  default_credits: 3,
  async run(ctx): Promise<SkillRunOutcome> {
    const credits = ctx.flat_credits ?? this.default_credits;
    const hasAsset =
      typeof ctx.input.audio_asset_id === 'string' ||
      typeof ctx.input.asset_id === 'string' ||
      typeof ctx.input.bytes_base64 === 'string';

    if (!hasAsset) {
      return {
        ok: false,
        skill_id: this.skill_id,
        code: 'invalid_input',
        message:
          'input requires audio_asset_id, asset_id, or bytes_base64 (user-uploaded audio only)',
      };
    }

    // TODO(execute): Container/ffmpeg transcode per output_format / bitrate_kbps / sample_rate_hz.
    return {
      ok: true,
      skill_id: this.skill_id,
      runtime_status: 'needs_container',
      artifact: {
        mime: 'application/json',
        meta: {
          stub: true,
          runtime: 'container',
          planned_output_format: ctx.config.output_format ?? 'mp3',
        },
      },
      usage: {
        credits,
        unit: 'job',
        unit_count: 1,
        skill_id: this.skill_id,
      },
      warnings: [
        'skill.audio.convert: requires Container/ffmpeg; local Node smoke OK later. No fake audio produced.',
      ],
      config: ctx.config,
    };
  },
};
