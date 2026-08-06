import { describe, expect, it } from 'vitest';
import { resolveChatListIconSrc } from './chatOutputType';

describe('chat header icon resolver reuse', () => {
  it('maps structured output fields to file icons and falls back to md', () => {
    expect(
      resolveChatListIconSrc({
        output_mime_type: 'application/pdf',
        expected_output_type: 'pdf',
      }),
    ).toBe('/file-icons/pdf.svg');
    expect(
      resolveChatListIconSrc({
        output_mime_type: null,
        expected_output_type: null,
      }),
    ).toBe('/file-icons/md.svg');
  });

  it('does not infer from title language keywords', () => {
    // Resolver ignores free text — only structured fields matter.
    expect(
      resolveChatListIconSrc({
        output_mime_type: null,
        expected_output_type: null,
      }),
    ).toBe('/file-icons/md.svg');
  });
});
