#!/usr/bin/env npx tsx
/** In-process smoke: npx tsx scripts/skill-smoke.mts */
import { runSkill } from '../worker/src/skills/index.ts';

async function main() {
  const norm = await runSkill('skill.text.normalize', {
    markdown: '---\nt:1\n---\n\n#Hi\n\n\nkeep words\n',
  });
  console.log(
    'text_normalizer',
    norm.ok && norm.runtime_status,
    JSON.stringify(norm.ok ? norm.artifact.text : norm),
  );

  const clean = await runSkill(
    'skill.transcript.cleanup',
    {
      transcript:
        '1\n00:00:00,000 --> 00:00:01,000\nHello\n\n2\n00:00:01,000 --> 00:00:02,000\nworld\n',
    },
    { input_format: 'srt' },
  );
  console.log(
    'transcript_cleaner',
    clean.ok && clean.runtime_status,
    JSON.stringify(clean.ok ? clean.artifact.text : clean),
  );

  const audio = await runSkill('skill.audio.convert', { asset_id: 'a1' });
  console.log('audio_converter', audio.ok && audio.runtime_status);

  const stt = await runSkill('skill.media.transcribe', {
    media_asset_id: 'm1',
    duration_seconds: 20,
  });
  console.log(
    'media_transcriber',
    stt.ok && stt.runtime_status,
    'credits',
    stt.ok ? stt.usage.credits : stt,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
