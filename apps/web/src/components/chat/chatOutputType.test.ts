import { describe, expect, it } from 'vitest';
import {
  chatOutputIconSrc,
  iconKeyFromMime,
  resolveChatListIconSrc,
  resolveChatOutputType,
} from './chatOutputType';

describe('resolveChatOutputType priority', () => {
  it('prefers latest succeeded final artifact mime over everything else', () => {
    const resolved = resolveChatOutputType({
      finalArtifact: { mime_type: 'application/pdf', filename: 'report.pdf' },
      taskExpectedOutput: 'video',
      crewPlanFinalStep: { expected_output: 'image' },
      brief: { deliverable: 'markdown', deliverables: ['markdown'] },
    });
    expect(resolved.iconKey).toBe('pdf');
    expect(resolved.mimeType).toBe('application/pdf');
  });

  it('uses artifact filename extension when mime missing', () => {
    expect(
      resolveChatOutputType({
        finalArtifact: { filename: 'clip.mkv' },
        brief: { deliverable: 'pdf' },
      }).iconKey,
    ).toBe('mkv');
  });

  it('falls through to task expected output when no final artifact', () => {
    expect(
      resolveChatOutputType({
        taskExpectedOutput: 'video',
        crewPlanFinalStep: { expected_output: 'pdf' },
        brief: { deliverable: 'image' },
      }).iconKey,
    ).toBe('mp4');
  });

  it('uses crew plan final step expected_output before brief', () => {
    expect(
      resolveChatOutputType({
        crewPlanFinalStep: {
          expected_output: 'image',
          writes: ['step_3_output'],
          output_mime: null,
        },
        brief: { deliverable: 'pdf', deliverables: ['pdf'] },
      }).iconKey,
    ).toBe('png');
  });

  it('uses crew plan output_mime contract when present', () => {
    expect(
      resolveChatOutputType({
        crewPlanFinalStep: {
          expected_output: 'document',
          output_mime: 'application/pdf',
        },
      }).iconKey,
    ).toBe('pdf');
  });

  it('uses IntentBrief deliverable when higher sources missing', () => {
    expect(
      resolveChatOutputType({
        brief: { deliverable: 'pdf', deliverables: ['pdf'] },
      }).iconKey,
    ).toBe('pdf');
    expect(
      resolveChatOutputType({
        brief: { deliverable: null, deliverables: ['video'] },
      }).iconKey,
    ).toBe('mp4');
  });

  it('falls back to md when no structured type is available', () => {
    expect(resolveChatOutputType({}).iconKey).toBe('md');
    expect(
      resolveChatOutputType({
        brief: { deliverable: null, deliverables: [] },
        crewPlanFinalStep: { writes: ['step_1_output'] },
      }).iconKey,
    ).toBe('md');
  });

  it('does not infer type from free-text title-like fields (absent from hints)', () => {
    // Resolver has no title parameter — callers must not pass prompt text.
    expect(
      resolveChatOutputType({
        brief: { deliverable: 'custom', deliverables: ['custom'] },
      }).iconKey,
    ).toBe('md');
  });
});

describe('MIME → icon mapping', () => {
  it('maps common MIME types', () => {
    expect(iconKeyFromMime('application/pdf')).toBe('pdf');
    expect(iconKeyFromMime('image/png')).toBe('png');
    expect(iconKeyFromMime('image/jpeg')).toBe('jpg');
    expect(iconKeyFromMime('image/gif')).toBe('gif');
    expect(iconKeyFromMime('video/mp4')).toBe('mp4');
    expect(iconKeyFromMime('video/x-matroska')).toBe('mkv');
    expect(iconKeyFromMime('text/plain')).toBe('txt');
    expect(iconKeyFromMime('text/markdown')).toBe('md');
    expect(iconKeyFromMime('application/zip')).toBe('zip');
    expect(iconKeyFromMime('image/webp')).toBe('png');
    expect(iconKeyFromMime('video/webm')).toBe('mp4');
    expect(iconKeyFromMime('text/html')).toBe('html');
  });

  it('returns null for unrecognized mime so priority can continue', () => {
    expect(iconKeyFromMime('application/octet-stream')).toBeNull();
    expect(iconKeyFromMime(null)).toBeNull();
  });
});

describe('icon src helpers', () => {
  it('builds public file-icon paths and defaults to md', () => {
    expect(chatOutputIconSrc('pdf')).toBe('/file-icons/pdf.svg');
    expect(chatOutputIconSrc('unknown')).toBe('/file-icons/md.svg');
    expect(chatOutputIconSrc(null)).toBe('/file-icons/md.svg');
  });

  it('maps additive list API fields', () => {
    expect(resolveChatListIconSrc({ output_mime_type: 'application/pdf' })).toBe(
      '/file-icons/pdf.svg',
    );
    expect(resolveChatListIconSrc({ expected_output_type: 'video' })).toBe(
      '/file-icons/mp4.svg',
    );
    expect(resolveChatListIconSrc({})).toBe('/file-icons/md.svg');
  });
});
