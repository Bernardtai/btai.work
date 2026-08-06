import { createSkillRunner } from './runner';
import type { SkillHandler, SkillRunOutcome, SkillRunner } from './types';
import { audioConvertHandler } from './handlers/audio-convert';
import { documentAssembleHandler } from './handlers/document-assemble';
import { imageConvertHandler } from './handlers/image-convert';
import { mediaTranscribeHandler } from './handlers/media-transcribe';
import { textNormalizeHandler } from './handlers/text-normalize';
import { transcriptCleanupHandler } from './handlers/transcript-cleanup';
import { videoProcessHandler } from './handlers/video-process';

export * from './types';
export { validateAndApplyConfig, SkillConfigError } from './config';
export { createSkillRunner } from './runner';

const FIRST_PARTY_HANDLERS: SkillHandler[] = [
  documentAssembleHandler,
  imageConvertHandler,
  videoProcessHandler,
  audioConvertHandler,
  textNormalizeHandler,
  transcriptCleanupHandler,
  mediaTranscribeHandler,
];

/** Default first-party SkillRunner (Registry dispatch — not WfP). */
export const defaultSkillRunner: SkillRunner = createSkillRunner(FIRST_PARTY_HANDLERS);

export function getSkillRunner(): SkillRunner {
  return defaultSkillRunner;
}

export function listRegisteredSkillIds(): string[] {
  return defaultSkillRunner.list();
}

export async function runSkill(
  skillId: string,
  input: Record<string, unknown>,
  config?: Record<string, unknown>,
  options?: {
    config_schema?: Record<string, unknown>;
    flat_credits?: number;
    host?: import('./types').SkillHostBindings;
  },
): Promise<SkillRunOutcome> {
  return defaultSkillRunner.run({
    skill_id: skillId,
    input,
    config,
    config_schema: options?.config_schema,
    flat_credits: options?.flat_credits,
    host: options?.host,
  });
}
