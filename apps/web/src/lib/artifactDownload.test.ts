import { describe, expect, it } from 'vitest';
import {
  artifactDownloadPath,
  filenameForArtifactDownload,
  filenameFromContentDisposition,
} from './api';

describe('artifact download helpers', () => {
  it('builds the owner-checked download path', () => {
    expect(artifactDownloadPath('art-123')).toBe('/artifacts/art-123/download');
    expect(artifactDownloadPath('a/b')).toBe('/artifacts/a%2Fb/download');
  });

  it('parses Content-Disposition filenames', () => {
    expect(
      filenameFromContentDisposition('attachment; filename="art-123.mp4"'),
    ).toBe('art-123.mp4');
    expect(
      filenameFromContentDisposition("attachment; filename*=UTF-8''snow%20scene.mp4"),
    ).toBe('snow scene.mp4');
    expect(filenameFromContentDisposition(null)).toBeNull();
  });

  it('falls back to mime-derived extension instead of bare .bin', () => {
    expect(
      filenameForArtifactDownload('art-1', null, 'application/pdf'),
    ).toBe('art-1.pdf');
    expect(
      filenameForArtifactDownload('art-1', null, 'video/mp4'),
    ).toBe('art-1.mp4');
    expect(
      filenameForArtifactDownload('art-1', null, 'text/markdown; charset=utf-8'),
    ).toBe('art-1.md');
    expect(
      filenameForArtifactDownload(
        'art-1',
        'attachment; filename="report.pdf"',
        'application/octet-stream',
      ),
    ).toBe('report.pdf');
  });
});
