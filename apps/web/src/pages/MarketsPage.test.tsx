import { createElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { MarketsLoadedView } from './MarketsPage';
import { t } from '../i18n';
import type { MarketsCrew } from '../lib/marketsCrews';

vi.mock('../hooks/useLocale', () => ({
  useLocale: () => 'en',
}));

const crews: MarketsCrew[] = [
  {
    id: 'official.structured-pdf-studio',
    title: '可編輯商業提案工作室',
    title_en: 'Editable Business Proposal Studio',
    executable: true,
    official: true,
    estimated_credits_min: 4510,
    duration_label: { en: '~3–8 min' },
    trial_eligible: true,
    poster: {
      kind: 'image',
      url: '/crew-samples/proposal-preview.jpg',
      is_scaffold: false,
    },
    samples: [
      {
        kind: 'image',
        url: '/crew-samples/proposal-preview.jpg',
        is_scaffold: false,
      },
    ],
  },
  {
    id: 'official.social-post-pack',
    title: '社群貼文包',
    title_en: 'Social Post Pack',
    executable: true,
    official: true,
    duration_label: { en: '~2–5 min' },
    trial_eligible: true,
    poster: {
      kind: 'image',
      url: '/crew-samples/social-post-post-1.png',
      is_scaffold: false,
    },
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
    ],
  },
];

function renderMarkets() {
  return renderToStaticMarkup(
    createElement(MemoryRouter, null, createElement(MarketsLoadedView, { crews })),
  );
}

describe('MarketsLoadedView', () => {
  it('shows Crew Marketplace hero without flagship CTAs, trial chip, or proposal badge row', () => {
    const html = renderMarkets();
    expect(html).toContain(t('en', 'crews.flagshipTitle'));
    expect(html).toContain(t('en', 'crews.flagshipBody'));
    expect(html).not.toContain(t('en', 'crews.startMake'));
    expect(html).not.toContain(t('en', 'crews.viewSample'));
    expect(html).not.toContain(t('en', 'crews.trialBadge'));
    // Flagship no longer highlights Editable Business Proposal Studio as a CTA chip.
    expect(html.indexOf('Editable Business Proposal Studio')).toBeGreaterThan(-1); // still a card title
  });

  it('renders card chips and multi-sample carousel without per-card CTAs', () => {
    const html = renderMarkets();
    expect(html).toContain(t('en', 'crews.creditsApprox'));
    expect(html).toContain('4,510');
    expect(html).toContain(t('en', 'crews.durationApprox'));
    expect(html).toContain('/crew-samples/social-post-post-1.png');
    expect(html).toContain('/crew-samples/social-post-post-2.png');
    expect(html).toContain(t('en', 'crews.sampleCarouselLabel'));
    expect(html).not.toContain('>' + t('en', 'crews.startMake') + '<');
  });
});

describe('Markets i18n', () => {
  it('localizes Marketplace title and subtitle in all three locales', () => {
    expect(t('en', 'crews.flagshipTitle')).toBe('Crew Marketplace');
    expect(t('zh-TW', 'crews.flagshipTitle')).toBe('Crew Marketplace');
    expect(t('zh-CN', 'crews.flagshipTitle')).toBe('Crew Marketplace');
    expect(t('zh-TW', 'crews.flagshipBody')).toContain('Marketplace');
    expect(t('zh-CN', 'crews.flagshipBody')).toContain('Marketplace');
  });
});
