import { describe, it, expect } from 'vitest';
import { resolvePhaseLabel, computeProgressKN } from './phaseLabels';

describe('resolvePhaseLabel', () => {
  it('returns null for empty/undefined/null phase', () => {
    expect(resolvePhaseLabel(null, 'en')).toBeNull();
    expect(resolvePhaseLabel(undefined, 'en')).toBeNull();
    expect(resolvePhaseLabel('', 'en')).toBeNull();
  });

  it('returns null for unknown phase', () => {
    expect(resolvePhaseLabel('unknown_phase', 'en')).toBeNull();
  });

  it('resolves known phases in English', () => {
    expect(resolvePhaseLabel('assemble_document', 'en')).toBe('Assembling document');
    expect(resolvePhaseLabel('generate_image', 'en')).toBe('Generating image');
    expect(resolvePhaseLabel('process_audio', 'en')).toBe('Processing audio');
    expect(resolvePhaseLabel('generate_video', 'en')).toBe('Generating video');
    expect(resolvePhaseLabel('extract', 'en')).toBe('Extracting content');
  });

  it('resolves known phases in zh-TW', () => {
    expect(resolvePhaseLabel('assemble_document', 'zh-TW')).toBe('組裝文件');
    expect(resolvePhaseLabel('generate_video', 'zh-TW')).toBe('產生影片');
  });

  it('resolves known phases in zh-CN', () => {
    expect(resolvePhaseLabel('assemble_document', 'zh-CN')).toBe('组装文件');
    expect(resolvePhaseLabel('generate_video', 'zh-CN')).toBe('生成视频');
  });
});

describe('computeProgressKN', () => {
  it('returns null for empty workers', () => {
    expect(computeProgressKN([])).toBeNull();
  });

  it('returns current/total when a worker is running', () => {
    expect(
      computeProgressKN([
        { status: 'done' },
        { status: 'running' },
        { status: 'waiting' },
        { status: 'waiting' },
      ]),
    ).toEqual({ current: 2, total: 4 });
  });

  it('returns first running index when multiple are running', () => {
    expect(
      computeProgressKN([
        { status: 'done' },
        { status: 'done' },
        { status: 'running' },
        { status: 'running' },
      ]),
    ).toEqual({ current: 3, total: 4 });
  });

  it('returns total/total when all done', () => {
    expect(
      computeProgressKN([
        { status: 'done' },
        { status: 'done' },
        { status: 'done' },
      ]),
    ).toEqual({ current: 3, total: 3 });
  });

  it('returns doneCount+1 when none running but some done', () => {
    expect(
      computeProgressKN([
        { status: 'done' },
        { status: 'done' },
        { status: 'waiting' },
        { status: 'waiting' },
      ]),
    ).toEqual({ current: 3, total: 4 });
  });

  it('returns null when none started', () => {
    expect(
      computeProgressKN([
        { status: 'waiting' },
        { status: 'waiting' },
      ]),
    ).toBeNull();
  });

  it('handles failed workers as non-running', () => {
    // doneCount=1, so current = doneCount + 1 = 2
    expect(
      computeProgressKN([
        { status: 'done' },
        { status: 'failed' },
        { status: 'waiting' },
      ]),
    ).toEqual({ current: 2, total: 3 });
  });
});
