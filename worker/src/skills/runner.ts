import { SkillConfigError, validateAndApplyConfig } from './config';
import type {
  SkillHandler,
  SkillId,
  SkillRunInput,
  SkillRunOutcome,
  SkillRunner,
} from './types';

export function createSkillRunner(handlers: SkillHandler[]): SkillRunner {
  const map = new Map<string, SkillHandler>();
  for (const handler of handlers) {
    if (map.has(handler.skill_id)) {
      throw new Error(`Duplicate skill registration: ${handler.skill_id}`);
    }
    map.set(handler.skill_id, handler);
  }

  return {
    has(skill_id: string) {
      return map.has(skill_id);
    },

    list() {
      return [...map.keys()] as SkillId[];
    },

    async run(request: SkillRunInput): Promise<SkillRunOutcome> {
      const skillId = request.skill_id;
      const handler = map.get(skillId);
      if (!handler) {
        return {
          ok: false,
          skill_id: skillId,
          code: 'unknown_skill',
          message: `Unknown skill_id: ${skillId}`,
        };
      }

      let config: Record<string, unknown>;
      try {
        config = validateAndApplyConfig(request.config, request.config_schema);
      } catch (err) {
        if (err instanceof SkillConfigError) {
          return {
            ok: false,
            skill_id: skillId,
            code: err.code,
            message: err.message,
            details: err.details,
          };
        }
        throw err;
      }

      return handler.run({
        skill_id: handler.skill_id,
        input: request.input ?? {},
        config,
        flat_credits: request.flat_credits,
        host: request.host,
      });
    },
  };
}
