import type { ConfigSchemaField, SkillErrorCode } from './types';

export class SkillConfigError extends Error {
  readonly code: SkillErrorCode = 'invalid_config';
  readonly details: Record<string, unknown>;

  constructor(message: string, details: Record<string, unknown> = {}) {
    super(message);
    this.name = 'SkillConfigError';
    this.details = details;
  }
}

/**
 * Apply Catalog `config_schema` defaults and validate types/enums/ranges.
 * Unknown keys are kept (runtime may ignore); invalid known keys throw.
 */
export function validateAndApplyConfig(
  raw: Record<string, unknown> | undefined,
  schema: Record<string, unknown> | undefined,
): Record<string, unknown> {
  const input = { ...(raw ?? {}) };
  if (!schema || Object.keys(schema).length === 0) {
    return input;
  }

  const out: Record<string, unknown> = { ...input };

  for (const [key, fieldRaw] of Object.entries(schema)) {
    const field = fieldRaw as ConfigSchemaField;
    const hasValue = Object.prototype.hasOwnProperty.call(input, key);
    let value = hasValue ? input[key] : undefined;

    if (!hasValue || value === undefined) {
      if (Object.prototype.hasOwnProperty.call(field, 'default')) {
        out[key] = field.default;
      }
      continue;
    }

    out[key] = coerceAndValidateField(key, value, field);
  }

  return out;
}

function coerceAndValidateField(
  key: string,
  value: unknown,
  field: ConfigSchemaField,
): unknown {
  const type = field.type ?? 'string';

  if (value === null) {
    if (field.default === null || Object.prototype.hasOwnProperty.call(field, 'default')) {
      return null;
    }
    throw new SkillConfigError(`config.${key} must not be null`, { key, value });
  }

  switch (type) {
    case 'enum': {
      const values = field.values ?? [];
      if (!values.includes(value)) {
        throw new SkillConfigError(
          `config.${key} must be one of: ${values.map(String).join('|')}`,
          { key, value, values },
        );
      }
      return value;
    }
    case 'boolean': {
      if (typeof value !== 'boolean') {
        throw new SkillConfigError(`config.${key} must be boolean`, { key, value });
      }
      return value;
    }
    case 'integer': {
      if (typeof value !== 'number' || !Number.isInteger(value)) {
        throw new SkillConfigError(`config.${key} must be an integer`, { key, value });
      }
      if (field.min != null && value < field.min) {
        throw new SkillConfigError(`config.${key} must be >= ${field.min}`, { key, value });
      }
      if (field.max != null && value > field.max) {
        throw new SkillConfigError(`config.${key} must be <= ${field.max}`, { key, value });
      }
      return value;
    }
    case 'number': {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new SkillConfigError(`config.${key} must be a finite number`, { key, value });
      }
      if (field.min != null && value < field.min) {
        throw new SkillConfigError(`config.${key} must be >= ${field.min}`, { key, value });
      }
      if (field.max != null && value > field.max) {
        throw new SkillConfigError(`config.${key} must be <= ${field.max}`, { key, value });
      }
      return value;
    }
    case 'string': {
      if (typeof value !== 'string') {
        throw new SkillConfigError(`config.${key} must be a string`, { key, value });
      }
      return value;
    }
    default:
      return value;
  }
}
