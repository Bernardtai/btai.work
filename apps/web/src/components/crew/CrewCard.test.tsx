import { createElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { CrewCard } from './CrewCard';
import { t } from '../../i18n';

vi.mock('../../hooks/useLocale', () => ({
  useLocale: () => 'en',
}));

function renderCard(props: Partial<Parameters<typeof CrewCard>[0]> = {}) {
  return renderToStaticMarkup(
    createElement(
      MemoryRouter,
      null,
      createElement(CrewCard, {
        crewId: 'official.social-post-pack',
        title: 'Social Post Pack',
        description: 'Three captions + images',
        creditsEstimate: 12_500,
        durationLabel: '~2–5 min',
        official: true,
        executable: true,
        slides: [
          {
            id: 's1',
            url: '/crew-samples/social-post-post-1.png',
            alt: 'Post 1',
            kind: 'image',
          },
          {
            id: 's2',
            url: '/crew-samples/social-post-post-2.png',
            alt: 'Post 2',
            kind: 'image',
          },
        ],
        scaffoldPoster: false,
        ...props,
      }),
    ),
  );
}

describe('CrewCard Markets layout', () => {
  it('uses one canonical semantic link for the card without nesting carousel controls', () => {
    const html = renderCard();
    const links = html.match(/<a\b/g) ?? [];

    expect(links).toHaveLength(1);
    expect(html).toContain('href="/crews/official.social-post-pack"');
    expect(html).toContain('after:absolute');
    expect(html).toContain('focus-visible:after:outline');
    expect(html).not.toMatch(/<a\b[^>]*>[\s\S]*<button\b[\s\S]*<\/a>/);
  });

  it('shows credits + duration chips under media and no per-card CTAs or trial chip', () => {
    const html = renderCard();
    expect(html).toContain(t('en', 'crews.creditsApprox'));
    expect(html).toContain('12,500');
    expect(html).toContain(t('en', 'crews.durationApprox'));
    expect(html).toContain('~2–5 min');
    expect(html).not.toContain(t('en', 'crews.startMake'));
    expect(html).not.toContain(t('en', 'crews.viewSample'));
    expect(html).not.toContain(t('en', 'crews.trialBadge'));
    expect(html).toContain('role="region"');
    expect(html).toContain(t('en', 'crews.sampleCarouselLabel'));
  });

  it('hides carousel controls for a single sample', () => {
    const html = renderCard({
      slides: [
        {
          id: 'only',
          url: '/crew-samples/brand-visual-key.png',
          alt: 'Key visual',
          kind: 'image',
        },
      ],
    });
    expect(html).toContain('/crew-samples/brand-visual-key.png');
    expect(html).not.toContain('role="region"');
    expect(html).not.toContain(t('en', 'crews.sampleSlide').replace('{n}', '1'));
  });
});
