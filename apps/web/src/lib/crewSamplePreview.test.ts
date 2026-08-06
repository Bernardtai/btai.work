import { describe, expect, it } from 'vitest';
import { getCrewPreviewSlides } from './crewMarketing';
import type { MarketsCrew } from './marketsCrews';

describe('crew sample video + download contract', () => {
  it('renders idea-to-video live sample as playable video (not poster-only image)', () => {
    const crew: MarketsCrew = {
      id: 'official.idea-to-video-concept',
      title: 'Idea-to-Video',
      executable: true,
      samples: [
        {
          kind: 'image',
          url: '/crew-samples/idea-to-video-style-frame.jpg',
          is_scaffold: false,
          alt: { en: 'Style frame' },
          download_url: '/crew-samples/idea-to-video-style-frame.png',
        },
        {
          kind: 'video',
          url: '/crew-samples/idea-to-video-concept.mp4',
          poster_url: '/crew-samples/idea-to-video-poster.jpg',
          is_scaffold: false,
          alt: { en: 'Silent ~5s concept MP4' },
          caption: {
            en: 'Silent preview — BGM mux deferred',
            'zh-TW': '無聲預覽 — BGM 疊加延後',
            'zh-CN': '无声预览 — BGM 叠加延后',
          },
          download_url: '/crew-samples/idea-to-video-concept.mp4',
        },
      ],
    };

    const slides = getCrewPreviewSlides('en', crew);
    const video = slides.find((s) => s.kind === 'video');
    expect(video).toBeDefined();
    expect(video?.is_scaffold).toBe(false);
    expect(video?.url).toMatch(/\.mp4$/i);
    expect(video?.url).not.toMatch(/\.(jpg|jpeg|png|webp)$/i);
    expect(video?.poster_url).toMatch(/poster\.jpg$/i);
    expect(video?.download_url).toMatch(/\.mp4$/i);
    expect(video?.caption).toMatch(/silent/i);
    expect(video?.audio_status).toBe('silent');
  });

  it('marks mux / snow samples with_audio when caption claims verified audio', () => {
    const slides = getCrewPreviewSlides('en', {
      id: 'official.short-video-mux',
      title: 'Mux',
      executable: true,
      samples: [
        {
          kind: 'video',
          url: '/crew-samples/short-video-mux.mp4',
          poster_url: '/crew-samples/short-video-mux-poster.jpg',
          is_scaffold: false,
          caption: {
            en: 'Not Idea-to-Video — mux post-process only; audio track present',
          },
        },
      ],
    });
    expect(slides[0]?.audio_status).toBe('with_audio');
  });

  it('exposes downloadable DOCX for proposal sample (preview image alone is insufficient)', () => {
    const crew: MarketsCrew = {
      id: 'official.structured-pdf-studio',
      title: 'Proposal',
      executable: true,
      samples: [
        {
          kind: 'document',
          url: '/crew-samples/proposal-preview.jpg',
          is_scaffold: false,
          alt: { en: 'DOCX text extract — download for layout' },
          download_url: '/crew-samples/proposal-sample.docx',
          caption: {
            en: 'Download editable DOCX to view real layout — preview is text extract only',
            'zh-TW': '下載可編輯 DOCX 查看真實版面 — 預覽僅為文字摘錄',
            'zh-CN': '下载可编辑 DOCX 查看真实版面 — 预览仅为文字摘录',
          },
        },
      ],
    };

    const slides = getCrewPreviewSlides('zh-TW', crew);
    expect(slides).toHaveLength(1);
    expect(slides[0]?.kind).toBe('document');
    expect(slides[0]?.url).toMatch(/proposal-preview\.(jpg|webp)$/i);
    expect(slides[0]?.download_url).toMatch(/\.docx$/i);
    expect(slides[0]?.is_scaffold).toBe(false);
    expect(slides[0]?.caption).toMatch(/DOCX|layout|extract/i);
  });

  it('keeps scaffold samples without inventing download URLs', () => {
    const slides = getCrewPreviewSlides('en', {
      id: 'official.snow-scene-short',
      title: 'Snow',
      executable: true,
      samples: [{ kind: 'image', is_scaffold: true, alt: { en: 'Scaffold' } }],
    });
    expect(slides[0]?.is_scaffold).toBe(true);
    expect(slides[0]?.download_url).toBeUndefined();
    expect(slides[0]?.url).toBeUndefined();
  });
});
