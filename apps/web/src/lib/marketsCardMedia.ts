import type { Locale } from '../i18n';
import type { CrewSampleMedia, MarketsCrew } from './marketsCrews';
import { pickLocalized } from './marketsCrews';
import { sanitizeCrewSamplePublicPath } from './crewSampleUrl';

export type MarketsCardSlide = {
  id: string;
  url: string;
  alt: string;
  kind: 'image' | 'video';
};

function imageUrlFromMedia(media: CrewSampleMedia | undefined): string | undefined {
  if (!media) return undefined;
  if (media.kind === 'image') {
    return (
      sanitizeCrewSamplePublicPath(media.url) ||
      sanitizeCrewSamplePublicPath(media.poster_url) ||
      sanitizeCrewSamplePublicPath(media.download_url)
    );
  }
  if (media.kind === 'video') {
    // Card <img> must stay raster — never feed MP4 into img src.
    return (
      sanitizeCrewSamplePublicPath(media.poster_url) ||
      (media.url && !/\.mp4($|\?)/i.test(media.url)
        ? sanitizeCrewSamplePublicPath(media.url)
        : undefined)
    );
  }
  if (media.kind === 'document') {
    // Some document crews ship a raster text-extract preview under `url`
    // (e.g. proposal-preview.jpg) while download_url stays .docx/.pdf/.md.
    const candidate =
      sanitizeCrewSamplePublicPath(media.url) ||
      sanitizeCrewSamplePublicPath(media.poster_url);
    if (candidate && /\.(png|jpe?g|webp|gif)$/i.test(candidate)) return candidate;
  }
  return undefined;
}

/**
 * Markets card media: prefer image/raster samples for swipe; fall back to poster raster.
 * Skips non-raster documents and empty scaffold shells without URLs.
 */
export function resolveMarketsCardSlides(
  locale: Locale,
  crew: Pick<MarketsCrew, 'id' | 'poster' | 'samples' | 'title' | 'title_en'>,
): MarketsCardSlide[] {
  const slides: MarketsCardSlide[] = [];
  const seen = new Set<string>();

  const push = (media: CrewSampleMedia | undefined, index: number, source: string) => {
    const url = imageUrlFromMedia(media);
    if (!url || seen.has(url)) return;
    seen.add(url);
    slides.push({
      id: `${crew.id}-${source}-${index}`,
      url,
      alt:
        pickLocalized(locale, media?.alt) ||
        (locale === 'en' ? crew.title_en || crew.title : crew.title),
      kind: media?.kind === 'video' ? 'video' : 'image',
    });
  };

  (crew.samples ?? []).forEach((sample, index) => {
    push(sample, index, 'sample');
  });

  if (slides.length === 0) {
    push(crew.poster, 0, 'poster');
  }

  return slides;
}
