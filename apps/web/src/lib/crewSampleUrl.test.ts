import { describe, expect, it } from 'vitest';
import { sanitizeCrewSamplePublicPath } from './crewSampleUrl';
import { getCrewPreviewSlides } from './crewMarketing';
import type { MarketsCrew } from './marketsCrews';

describe('frontend crew sample URL defense', () => {
  it('drops malicious urls from preview slides', () => {
    const crew: MarketsCrew = {
      id: 'official.social-post-pack',
      title: 'Social',
      executable: true,
      official: true,
      samples: [
        {
          kind: 'image',
          is_scaffold: false,
          url: '//evil.example/x.png',
          download_url: 'javascript:alert(1)',
          alt: { en: 'bad' },
        },
        {
          kind: 'image',
          is_scaffold: false,
          url: '/crew-samples/social-post-post-1.png',
          download_url: '/crew-samples/social-post-post-1.png',
          alt: { en: 'ok' },
        },
      ],
    };
    const slides = getCrewPreviewSlides('en', crew);
    expect(slides[0]?.url).toBeUndefined();
    expect(slides[0]?.download_url).toBeUndefined();
    expect(slides[1]?.url).toBe('/crew-samples/social-post-post-1.png');
    expect(slides[1]?.download_url).toBe('/crew-samples/social-post-post-1.png');
  });

  it('rejects unsafe paths at helper boundary', () => {
    expect(sanitizeCrewSamplePublicPath('data:text/html,hi')).toBeUndefined();
    expect(sanitizeCrewSamplePublicPath('/crew-samples/ok.png')).toBe('/crew-samples/ok.png');
  });
});
