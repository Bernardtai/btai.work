import type { SkillHandler, SkillRunOutcome } from '../types';

/** Product packaging: 2 Credits per started 15-second block (min 1). */
export function transcribeCreditBlocks(durationSeconds: number): number {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return 1;
  return Math.max(1, Math.ceil(durationSeconds / 15));
}

/**
 * User-uploaded audio/video → transcript markdown.
 * No STT provider keys wired yet — honest `needs_stt_provider` stub.
 * Social URL scraping is explicitly out of scope.
 */
export const mediaTranscribeHandler: SkillHandler = {
  skill_id: 'skill.media.transcribe',
  runtime: 'workflow',
  default_credits: 2,
  async run(ctx): Promise<SkillRunOutcome> {
    if (typeof ctx.input.source_url === 'string' && ctx.input.source_url.trim()) {
      return {
        ok: false,
        skill_id: this.skill_id,
        code: 'invalid_input',
        message:
          'source_url is not supported (no social/link scraping). Upload audio/video asset only.',
        details: { rejected: 'source_url' },
      };
    }

    const hasAsset =
      typeof ctx.input.media_asset_id === 'string' ||
      typeof ctx.input.audio_asset_id === 'string' ||
      typeof ctx.input.video_asset_id === 'string' ||
      typeof ctx.input.asset_id === 'string' ||
      typeof ctx.input.bytes_base64 === 'string';

    if (!hasAsset) {
      return {
        ok: false,
        skill_id: this.skill_id,
        code: 'invalid_input',
        message:
          'input requires media_asset_id / audio_asset_id / video_asset_id / asset_id or bytes_base64',
      };
    }

    const duration =
      typeof ctx.input.duration_seconds === 'number'
        ? ctx.input.duration_seconds
        : typeof ctx.config.duration_seconds === 'number'
          ? ctx.config.duration_seconds
          : 15;

    const blocks = transcribeCreditBlocks(duration);
    const perBlock = ctx.flat_credits ?? this.default_credits;
    const credits = perBlock * blocks;

    // TODO(execute): wire Workers AI Whisper / OpenAI-compatible STT when keys exist.
    // Prefer Queue/Workflow for long media; never scrape YouTube/FB/IG.
    return {
      ok: true,
      skill_id: this.skill_id,
      runtime_status: 'needs_stt_provider',
      artifact: {
        mime: 'text/markdown',
        text: '',
        meta: {
          stub: true,
          duration_seconds: duration,
          credit_blocks_15s: blocks,
          stt: 'unbound',
        },
      },
      usage: {
        credits,
        unit: '15s_block',
        unit_count: blocks,
        skill_id: this.skill_id,
      },
      warnings: [
        'skill.media.transcribe: STT provider not configured. Catalog + SkillRunner contract ready; execute returns empty transcript until Whisper/Deepgram/Workers AI binding is wired.',
      ],
      config: ctx.config,
    };
  },
};
