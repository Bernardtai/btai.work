import { describe, expect, it } from 'vitest';
import { resolveMarketsCardSlides } from './marketsCardMedia';

describe('resolveMarketsCardSlides', () => {
  it('prefers image samples and skips documents', () => {
    const slides = resolveMarketsCardSlides('en', {
      id: 'official.social-post-pack',
      title: '社群貼文包',
      title_en: 'Social Post Pack',
      samples: [
        {
          kind: 'image',
          url: '/crew-samples/social-post-post-1.png',
          is_scaffold: false,
          alt: { en: 'Post 1' },
        },
        {
          kind: 'image',
          url: '/crew-samples/social-post-post-2.png',
          is_scaffold: false,
          alt: { en: 'Post 2' },
        },
        {
          kind: 'document',
          url: '/crew-samples/social-post-captions.md',
          is_scaffold: false,
        },
      ],
      poster: {
        kind: 'image',
        url: '/crew-samples/social-post-poster.png',
        is_scaffold: false,
      },
    });
    expect(slides).toHaveLength(2);
    expect(slides[0]?.url).toBe('/crew-samples/social-post-post-1.png');
    expect(slides[1]?.alt).toBe('Post 2');
  });

  it('uses video poster_url not mp4 for card img', () => {
    const slides = resolveMarketsCardSlides('zh-TW', {
      id: 'official.short-video-mux',
      title: '影片聲音增強器',
      title_en: 'Video Voice Enhancer',
      poster: {
        kind: 'video',
        url: '/crew-samples/short-video-mux.mp4',
        poster_url: '/crew-samples/short-video-mux-poster.jpg',
        is_scaffold: false,
      },
      samples: [
        {
          kind: 'video',
          url: '/crew-samples/short-video-mux.mp4',
          poster_url: '/crew-samples/short-video-mux-poster.jpg',
          is_scaffold: false,
          alt: { 'zh-TW': '影片聲音增強器樣本' },
        },
      ],
    });
    expect(slides).toHaveLength(1);
    expect(slides[0]?.url).toBe('/crew-samples/short-video-mux-poster.jpg');
    expect(slides[0]?.url).not.toMatch(/\.mp4$/);
  });

  it('uses raster preview under document kind (proposal DOCX text extract)', () => {
    const slides = resolveMarketsCardSlides('en', {
      id: 'official.structured-pdf-studio',
      title: '提案',
      title_en: 'Editable Business Proposal Studio',
      poster: {
        kind: 'document',
        url: '/crew-samples/proposal-preview.jpg',
        download_url: '/crew-samples/proposal-sample.docx',
        is_scaffold: false,
        alt: { en: 'DOCX text extract' },
      },
      samples: [
        {
          kind: 'document',
          url: '/crew-samples/proposal-preview.jpg',
          download_url: '/crew-samples/proposal-sample.docx',
          is_scaffold: false,
          alt: { en: 'DOCX text extract' },
        },
      ],
    });
    expect(slides).toHaveLength(1);
    expect(slides[0]?.url).toBe('/crew-samples/proposal-preview.jpg');
  });
});
