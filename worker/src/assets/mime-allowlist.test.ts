import { describe, expect, it } from 'vitest';
import {
  ALLOWED_CHAT_MIMES,
  DOCX_MIME,
  MIME_ALLOWLIST,
  PDF_MIME,
  PPTX_MIME,
  XLSX_MIME,
} from './mime-allowlist';
import { validateUploadIntent } from './service';

describe('MIME allowlist consistency', () => {
  it('chat allowlist includes documents + webp', () => {
    for (const mime of [
      'image/jpeg',
      'image/png',
      'image/webp',
      'text/plain',
      PDF_MIME,
      DOCX_MIME,
      XLSX_MIME,
      PPTX_MIME,
    ]) {
      expect(ALLOWED_CHAT_MIMES.has(mime)).toBe(true);
      expect(MIME_ALLOWLIST[mime]).toBeTruthy();
    }
  });

  it('webp upload intent is allowed (ownership/upload aligned)', () => {
    expect(() =>
      validateUploadIntent({
        purpose: 'generic',
        mime_type: 'image/webp',
        byte_size: 1024,
      }),
    ).not.toThrow();
  });

  it('xlsx/pptx/pdf upload intents are allowed for generic', () => {
    for (const mime of [PDF_MIME, DOCX_MIME, XLSX_MIME, PPTX_MIME]) {
      expect(() =>
        validateUploadIntent({ purpose: 'generic', mime_type: mime, byte_size: 4096 }),
      ).not.toThrow();
    }
  });
});
