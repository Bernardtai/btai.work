import { describe, expect, it } from 'vitest';
import {
  resolveWorkersAiInferenceMode,
  workersAiInferenceEnabled,
  workersAiInferenceEnforced,
} from './workers-ai-mode';

describe('WORKERS_AI_INFERENCE mode', () => {
  it('defaults to off when unset', () => {
    expect(resolveWorkersAiInferenceMode(undefined)).toBe('off');
    expect(resolveWorkersAiInferenceMode('')).toBe('off');
    expect(resolveWorkersAiInferenceMode('bogus')).toBe('off');
  });

  it('accepts off / shadow / enforce', () => {
    expect(resolveWorkersAiInferenceMode('off')).toBe('off');
    expect(resolveWorkersAiInferenceMode('shadow')).toBe('shadow');
    expect(resolveWorkersAiInferenceMode('ENFORCE')).toBe('enforce');
  });

  it('enabled vs enforced', () => {
    expect(workersAiInferenceEnabled('off')).toBe(false);
    expect(workersAiInferenceEnabled('shadow')).toBe(true);
    expect(workersAiInferenceEnabled('enforce')).toBe(true);
    expect(workersAiInferenceEnforced('shadow')).toBe(false);
    expect(workersAiInferenceEnforced('enforce')).toBe(true);
  });
});
