import { describe, expect, it } from 'vitest';
import {
  assetDownloadPath,
  defaultUploadPurpose,
  inferUploadMimeType,
} from './api';

describe('asset upload helpers', () => {
  it('builds the owner-checked asset download path', () => {
    expect(assetDownloadPath('asset-123')).toBe('/assets/asset-123/download');
    expect(assetDownloadPath('a/b')).toBe('/assets/a%2Fb/download');
  });

  it('infers MIME from filename when File.type is empty', () => {
    expect(
      inferUploadMimeType({ name: 'photo.JPG', type: '', size: 1 } as File),
    ).toBe('image/jpeg');
    expect(
      inferUploadMimeType({ name: 'shot.png', type: '', size: 1 } as File),
    ).toBe('image/png');
    expect(
      inferUploadMimeType({ name: 'shot.webp', type: '', size: 1 } as File),
    ).toBe('image/webp');
    expect(
      inferUploadMimeType({ name: 'brief.md', type: '', size: 1 } as File),
    ).toBe('text/markdown');
    expect(
      inferUploadMimeType({ name: 'report.pdf', type: '', size: 1 } as File),
    ).toBe('application/pdf');
    expect(
      inferUploadMimeType({ name: 'deck.pptx', type: '', size: 1 } as File),
    ).toBe('application/vnd.openxmlformats-officedocument.presentationml.presentation');
    expect(
      inferUploadMimeType({ name: 'sheet.xlsx', type: '', size: 1 } as File),
    ).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    expect(
      inferUploadMimeType({ name: 'x.bin', type: 'image/jpeg', size: 1 } as File),
    ).toBe('image/jpeg');
  });

  it('defaults Home/chat attach purpose to generic', () => {
    expect(defaultUploadPurpose('image/jpeg')).toBe('generic');
    expect(defaultUploadPurpose('text/plain')).toBe('generic');
  });
});
