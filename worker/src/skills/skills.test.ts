import { describe, expect, it } from 'vitest';
import { validateAndApplyConfig } from './config';
import { createSkillRunner, defaultSkillRunner, runSkill } from './index';
import { normalizeText } from './handlers/text-normalize';
import { cleanupTranscript } from './handlers/transcript-cleanup';
import { transcribeCreditBlocks } from './handlers/media-transcribe';
import type { SkillHandler } from './types';

const textNormalizeSchema = {
  strip_frontmatter: { type: 'boolean', default: true },
  collapse_blank_lines: { type: 'boolean', default: true },
  trim_trailing_whitespace: { type: 'boolean', default: true },
  normalize_headings: { type: 'boolean', default: true },
};

const audioSchema = {
  output_format: {
    type: 'enum',
    values: ['mp3', 'wav', 'aac', 'ogg'],
    default: 'mp3',
  },
  bitrate_kbps: { type: 'integer', min: 32, max: 320, default: 128 },
  sample_rate_hz: {
    type: 'enum',
    values: [16000, 22050, 44100, 48000],
    default: 44100,
  },
};

describe('SkillRunner registry', () => {
  it('registers all seven first-party skills', () => {
    const ids = defaultSkillRunner.list().sort();
    expect(ids).toEqual(
      [
        'skill.audio.convert',
        'skill.document.assemble',
        'skill.image.convert',
        'skill.media.transcribe',
        'skill.text.normalize',
        'skill.transcript.cleanup',
        'skill.video.process',
      ].sort(),
    );
  });

  it('returns unknown_skill for unregistered ids', async () => {
    const result = await runSkill('skill.does.not.exist', {});
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe('unknown_skill');
    }
  });

  it('validates config against schema before dispatch', async () => {
    const result = await defaultSkillRunner.run({
      skill_id: 'skill.audio.convert',
      input: { asset_id: 'aud_1' },
      config: { output_format: 'flac' },
      config_schema: audioSchema,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe('invalid_config');
      expect(result.message).toContain('output_format');
    }
  });

  it('applies schema defaults when config omitted', () => {
    const cfg = validateAndApplyConfig({}, audioSchema);
    expect(cfg).toEqual({
      output_format: 'mp3',
      bitrate_kbps: 128,
      sample_rate_hz: 44100,
    });
  });
});

describe('skill.text.normalize (ready)', () => {
  it('strips frontmatter and collapses blank lines without rewriting prose', async () => {
    const input = `---
title: Demo
---

#Hello


World keeps   wording  
`;
    const result = await defaultSkillRunner.run({
      skill_id: 'skill.text.normalize',
      input: { markdown: input },
      config_schema: textNormalizeSchema,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.runtime_status).toBe('ready');
      expect(result.usage.credits).toBe(1);
      expect(result.artifact.text).toBe('# Hello\n\nWorld keeps   wording\n');
      // Prose tokens preserved (no creative rewrite).
      expect(result.artifact.text).toContain('World keeps');
    }
  });

  it('normalizeText is strict about content', () => {
    expect(normalizeText('keep **bold** and 中文', {})).toContain('keep **bold** and 中文');
  });
});

describe('skill.transcript.cleanup (ready)', () => {
  it('converts SRT to cleaned markdown paragraphs', async () => {
    const srt = `1
00:00:00,000 --> 00:00:01,500
Hello world

2
00:00:01,500 --> 00:00:03,000
this is a test
`;
    const result = await runSkill(
      'skill.transcript.cleanup',
      { transcript: srt },
      { input_format: 'srt', drop_timestamps: true },
      {
        config_schema: {
          input_format: {
            type: 'enum',
            values: ['auto', 'srt', 'vtt', 'text'],
            default: 'auto',
          },
          drop_timestamps: { type: 'boolean', default: true },
          drop_speaker_labels: { type: 'boolean', default: false },
          merge_short_lines: { type: 'boolean', default: true },
          ai_polish: { type: 'boolean', default: false },
        },
      },
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.runtime_status).toBe('ready');
      expect(result.usage.credits).toBe(2);
      expect(result.artifact.text).toContain('Hello world');
      expect(result.artifact.text).not.toContain('-->');
    }
  });

  it('cleanupTranscript drops plain timestamps', () => {
    const out = cleanupTranscript('[00:01] Speaker: hi there\n[00:02] next', {
      drop_timestamps: true,
      drop_speaker_labels: true,
    });
    expect(out).toContain('hi there');
    expect(out).not.toMatch(/00:01/);
    expect(out).not.toContain('Speaker:');
  });
});

describe('stub / deferred skills', () => {
  it('audio_converter reports needs_container', async () => {
    const result = await runSkill('skill.audio.convert', { asset_id: 'a1' }, {
      output_format: 'mp3',
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.runtime_status).toBe('needs_container');
      expect(result.usage.credits).toBe(3);
    }
  });

  it('video_processor reports needs_container when runtime unbound', async () => {
    const result = await runSkill(
      'skill.video.process',
      { video_bytes: new Uint8Array([1, 2, 3]) },
      { operation: 'mux_audio' },
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.runtime_status).toBe('needs_container');
      expect(result.usage.credits).toBe(5);
      expect(result.artifact.meta?.worker).toBe('video_processor.utility.local');
    }
  });

  it('media_transcriber rejects social URLs and reports needs_stt_provider', async () => {
    const blocked = await runSkill('skill.media.transcribe', {
      source_url: 'https://youtube.com/watch?v=x',
    });
    expect(blocked.ok).toBe(false);

    const stub = await runSkill('skill.media.transcribe', {
      media_asset_id: 'vid_1',
      duration_seconds: 40,
    });
    expect(stub.ok).toBe(true);
    if (stub.ok) {
      expect(stub.runtime_status).toBe('needs_stt_provider');
      expect(stub.usage.unit).toBe('15s_block');
      expect(stub.usage.unit_count).toBe(3);
      expect(stub.usage.credits).toBe(6);
    }
  });

  it('transcribeCreditBlocks ceilings correctly', () => {
    expect(transcribeCreditBlocks(1)).toBe(1);
    expect(transcribeCreditBlocks(15)).toBe(1);
    expect(transcribeCreditBlocks(16)).toBe(2);
  });

  it('document assemble produces xlsx/pptx; rejects unknown formats', async () => {
    const docx = await runSkill(
      'skill.document.assemble',
      { markdown: '# hi' },
      { output_format: 'docx' },
    );
    expect(docx.ok).toBe(true);
    if (docx.ok) {
      expect(docx.artifact?.mime).toContain('wordprocessingml');
    }

    const xlsx = await runSkill(
      'skill.document.assemble',
      { markdown: '| A | B |\n| --- | --- |\n| 1 | 2 |' },
      { output_format: 'xlsx' },
    );
    expect(xlsx.ok).toBe(true);
    if (xlsx.ok) {
      expect(xlsx.artifact?.mime).toContain('spreadsheetml');
      expect(xlsx.artifact?.bytes?.[0]).toBe(0x50);
      expect(xlsx.artifact?.bytes?.[1]).toBe(0x4b);
    }

    const pptx = await runSkill(
      'skill.document.assemble',
      { markdown: '# hi\n\nbody' },
      { output_format: 'pptx' },
    );
    expect(pptx.ok).toBe(true);
    if (pptx.ok) {
      expect(pptx.artifact?.mime).toContain('presentationml');
      expect(pptx.artifact?.bytes?.[0]).toBe(0x50);
    }

    const odd = await runSkill(
      'skill.document.assemble',
      { markdown: '# hi' },
      { output_format: 'keynote' },
    );
    expect(odd.ok).toBe(false);
    if (!odd.ok) expect(odd.code).toBe('unsupported_config');
  });

  it('document assemble produces real PDF bytes from markdown', async () => {
    const result = await runSkill(
      'skill.document.assemble',
      {
        markdown: '# 推廣計劃\n\n## 市場定位\n\n- 個人創作者\n- PDF 交付\n',
        title: '推廣計劃',
      },
      { output_format: 'pdf', locale: 'zh-TW' },
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.runtime_status).toBe('ready');
      expect(result.artifact.mime).toBe('application/pdf');
      expect(result.artifact.bytes?.byteLength).toBeGreaterThan(100);
      const head = new TextDecoder().decode(result.artifact.bytes!.slice(0, 8));
      expect(head.startsWith('%PDF')).toBe(true);
      expect(result.usage.credits).toBe(10);
      expect(result.warnings).toEqual([]);
    }
  });
});

describe('skill.video.process (video_processor Worker)', () => {
  it('mux_audio succeeds via SkillRunner + mock runtime', async () => {
    const { createMockVideoProcessBackend, PLATFORM_ASSET_SNOW_BGM } = await import(
      '../media/video-process-runtime'
    );
    const storage = new Map<string, Uint8Array>();
    storage.set(PLATFORM_ASSET_SNOW_BGM, new Uint8Array([0xff, 0xfb]));
    const assets = {
      async get(key: string) {
        const v = storage.get(key);
        return v ? { body: v } : null;
      },
    } as unknown as R2Bucket;

    const result = await defaultSkillRunner.run({
      skill_id: 'skill.video.process',
      input: {
        video_bytes: new Uint8Array([9, 9, 9]),
        audio_asset_ref: PLATFORM_ASSET_SNOW_BGM,
      },
      config: {
        operation: 'mux_audio',
        target_duration_seconds: 5,
      },
      host: {
        videoProcess: createMockVideoProcessBackend(),
        assets,
      },
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.runtime_status).toBe('ready');
      expect(result.artifact.bytes?.byteLength).toBeGreaterThanOrEqual(1024);
      expect(result.artifact.meta?.has_video).toBe(true);
      expect(result.artifact.meta?.has_audio).toBe(true);
      expect(result.usage.unit_count).toBe(1);
    }
  });
});

describe('createSkillRunner isolation', () => {
  it('can host a tiny custom handler for unit seams', async () => {
    const handler: SkillHandler = {
      skill_id: 'skill.text.normalize',
      runtime: 'worker',
      default_credits: 1,
      async run() {
        return {
          ok: true,
          skill_id: 'skill.text.normalize',
          runtime_status: 'ready',
          artifact: { text: 'x\n', mime: 'text/markdown' },
          usage: {
            credits: 1,
            unit: 'job',
            unit_count: 1,
            skill_id: 'skill.text.normalize',
          },
          warnings: [],
          config: {},
        };
      },
    };
    const runner = createSkillRunner([handler]);
    const result = await runner.run({ skill_id: 'skill.text.normalize', input: {} });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.artifact.text).toBe('x\n');
  });
});
