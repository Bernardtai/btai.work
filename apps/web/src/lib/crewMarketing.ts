import type { Locale } from '../i18n';
import { t } from '../i18n';
import type { CrewSampleMedia, MarketsCrew } from './marketsCrews';
import { isScaffoldPreview, pickLocalized } from './marketsCrews';
import { sanitizeCrewSamplePublicPath } from './crewSampleUrl';

export type CrewPreviewSlide = {
  id: string;
  label: string;
  kind: CrewSampleMedia['kind'];
  url?: string;
  poster_url?: string;
  download_url?: string;
  caption?: string;
  is_scaffold: boolean;
  /** Video sample audio honesty for a11y badge (no empty caption track). */
  audio_status?: 'silent' | 'with_audio' | 'unknown';
  /** Token-based showcase surface — never hardcoded hex. */
  surfaceClass: string;
};

const SURFACE_BY_KIND: Record<CrewSampleMedia['kind'], string> = {
  video: 'bg-[var(--gradient-featured)]',
  image: 'bg-[var(--color-bg-inset)]',
  document: 'bg-[var(--color-bg-elevated)]',
};

/** Infer audio honesty from catalog caption — never invent BGM. */
export function inferVideoAudioStatus(
  kind: CrewSampleMedia['kind'],
  caption?: string,
): 'silent' | 'with_audio' | 'unknown' | undefined {
  if (kind !== 'video') return undefined;
  const c = (caption ?? '').toLowerCase();
  if (/silent|無聲|无声|mux deferred|bgm mux deferred/.test(c)) return 'silent';
  if (/audio|bgm|音訊|音频|音軌|音轨|with verified|含音/.test(c)) return 'with_audio';
  return 'unknown';
}

function slidesFromSamples(
  locale: Locale,
  crewId: string,
  samples: CrewSampleMedia[] | undefined,
): CrewPreviewSlide[] {
  if (!samples?.length) return [];
  return samples.map((sample, index) => {
    const caption = pickLocalized(locale, sample.caption) || undefined;
    return {
      id: `${crewId}-sample-${index}`,
      label:
        pickLocalized(locale, sample.alt) ||
        t(locale, sample.is_scaffold === false ? 'crewDetail.sampleLive' : 'crewDetail.sampleScaffold'),
      kind: sample.kind,
      url: sanitizeCrewSamplePublicPath(sample.url),
      poster_url: sanitizeCrewSamplePublicPath(sample.poster_url),
      download_url: sanitizeCrewSamplePublicPath(sample.download_url),
      caption,
      is_scaffold: isScaffoldPreview(sample),
      audio_status: inferVideoAudioStatus(sample.kind, caption),
      surfaceClass: SURFACE_BY_KIND[sample.kind],
    };
  });
}

/** Prefer catalog sample metadata; fall back to explicit scaffold slides (not fake generations). */
export function getCrewPreviewSlides(locale: Locale, crew: MarketsCrew): CrewPreviewSlide[] {
  const fromCatalog = slidesFromSamples(locale, crew.id, crew.samples);
  if (fromCatalog.length > 0) return fromCatalog;

  if (crew.poster) {
    const caption = pickLocalized(locale, crew.poster.caption) || undefined;
    return [
      {
        id: `${crew.id}-poster`,
        label:
          pickLocalized(locale, crew.poster.alt) ||
          t(locale, 'crewDetail.sampleScaffold'),
        kind: crew.poster.kind,
        url: sanitizeCrewSamplePublicPath(crew.poster.url),
        poster_url: sanitizeCrewSamplePublicPath(crew.poster.poster_url),
        download_url: sanitizeCrewSamplePublicPath(crew.poster.download_url),
        caption,
        is_scaffold: isScaffoldPreview(crew.poster),
        audio_status: inferVideoAudioStatus(crew.poster.kind, caption),
        surfaceClass: SURFACE_BY_KIND[crew.poster.kind],
      },
    ];
  }

  // Rights-safe static scaffolds — never claim these are live provider outputs.
  const defaults: Array<{ id: string; labelKey: string; kind: CrewSampleMedia['kind'] }> = [
    { id: `${crew.id}-scaffold-1`, labelKey: 'crewDetail.sampleScaffold', kind: 'image' },
    { id: `${crew.id}-scaffold-2`, labelKey: 'crewDetail.sampleScaffoldAlt', kind: 'document' },
  ];
  return defaults.map((row) => ({
    id: row.id,
    label: t(locale, row.labelKey),
    kind: row.kind,
    is_scaffold: true,
    surfaceClass: SURFACE_BY_KIND[row.kind],
  }));
}

export function getCrewDetailCopy(locale: Locale, crewId: string) {
  if (crewId === 'official.snow-scene-short') {
    return {
      description: t(locale, 'crewDetail.snowScene.description'),
      expectations: [
        t(locale, 'crewDetail.snowScene.expect1'),
        t(locale, 'crewDetail.snowScene.expect2'),
        t(locale, 'crewDetail.snowScene.expect3'),
        t(locale, 'crewDetail.snowScene.expect4'),
      ],
    };
  }
  if (crewId === 'official.structured-pdf-studio') {
    return {
      description: t(locale, 'crewDetail.proposalStudio.description'),
      expectations: [
        t(locale, 'crewDetail.proposalStudio.expect1'),
        t(locale, 'crewDetail.proposalStudio.expect2'),
        t(locale, 'crewDetail.proposalStudio.expect3'),
      ],
    };
  }
  if (crewId === 'official.idea-to-video-concept') {
    return {
      description: t(locale, 'crewDetail.ideaToVideo.description'),
      expectations: [
        t(locale, 'crewDetail.ideaToVideo.expect1'),
        t(locale, 'crewDetail.ideaToVideo.expect2'),
        t(locale, 'crewDetail.ideaToVideo.expect3'),
      ],
    };
  }
  return {
    description: t(locale, 'crewDetail.genericDescription'),
    expectations: [
      t(locale, 'crewDetail.genericExpect1'),
      t(locale, 'crewDetail.genericExpect2'),
      t(locale, 'crewDetail.genericExpect3'),
    ],
  };
}
