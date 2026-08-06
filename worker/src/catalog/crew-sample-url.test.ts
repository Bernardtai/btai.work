import { describe, expect, it } from 'vitest';
import { sanitizeCrewSamplePublicPath } from './crew-sample-url';
import { projectCrewMarketing } from './crew-marketing';

describe('crew sample public URL allowlist', () => {
  it('accepts plain /crew-samples/ paths', () => {
    expect(sanitizeCrewSamplePublicPath('/crew-samples/brand-visual-key.png')).toBe(
      '/crew-samples/brand-visual-key.png',
    );
  });

  it('rejects scheme-relative, external, traversal, query, javascript, data', () => {
    const bad = [
      '//evil.example/crew-samples/x.png',
      'https://evil.example/x.png',
      '/crew-samples/../etc/passwd',
      '/crew-samples/x.png?x=1',
      '/crew-samples/x.png#frag',
      'javascript:alert(1)',
      'data:image/png;base64,aaa',
      '/other/x.png',
      '/crew-samples/%2e%2e/x.png',
    ];
    for (const u of bad) {
      expect(sanitizeCrewSamplePublicPath(u), u).toBeUndefined();
    }
  });

  it('strips unsafe url/poster_url/download_url from marketing projection', () => {
    const marketing = projectCrewMarketing({
      description_i18n: { en: 'Safe' },
      poster: {
        kind: 'image',
        is_scaffold: false,
        url: '//evil.example/pwn.png',
        poster_url: 'https://cdn.evil/x.png',
        download_url: '/crew-samples/ok.png',
        alt: { en: 'x' },
      },
      samples: [
        {
          kind: 'image',
          is_scaffold: false,
          url: '/crew-samples/../secret.png',
          download_url: 'javascript:alert(1)',
        },
      ],
    });
    expect(marketing.poster?.url).toBeUndefined();
    expect(marketing.poster?.poster_url).toBeUndefined();
    expect(marketing.poster?.download_url).toBe('/crew-samples/ok.png');
    expect(marketing.samples?.[0]?.url).toBeUndefined();
    expect(marketing.samples?.[0]?.download_url).toBeUndefined();
  });
});
