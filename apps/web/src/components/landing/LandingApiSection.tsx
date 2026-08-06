import { Code2, Plug, Webhook } from 'lucide-react';
import { Link } from 'react-router-dom';
import { HighContrastCard } from '../cards/HighContrastCard';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import { LandingSectionHeader } from './LandingSectionHeader';

const API_POINTS = [
  {
    icon: Code2,
    titleKey: 'landing.api.point1Title',
    bodyKey: 'landing.api.point1Body',
  },
  {
    icon: Plug,
    titleKey: 'landing.api.point2Title',
    bodyKey: 'landing.api.point2Body',
  },
  {
    icon: Webhook,
    titleKey: 'landing.api.point3Title',
    bodyKey: 'landing.api.point3Body',
  },
] as const;

export function LandingApiSection() {
  const locale = useLocale();

  return (
    <section className="ref-landing-section" aria-labelledby="landing-api-title">
      <LandingSectionHeader
        eyebrow={
          <>
            <Code2 aria-hidden />
            {t(locale, 'landing.api.eyebrow')}
          </>
        }
        title={t(locale, 'landing.api.title')}
        copy={t(locale, 'landing.api.copy')}
        titleId="landing-api-title"
      />

      <div className="ref-landing-api-layout">
        <div className="ref-landing-api-points">
          {API_POINTS.map((point) => {
            const Icon = point.icon;
            return (
              <HighContrastCard key={point.titleKey} padding="md" className="ref-landing-api-point">
                <span className="ref-landing-api-point-icon" aria-hidden>
                  <Icon />
                </span>
                <div>
                  <h3 className="ref-type-h3">{t(locale, point.titleKey)}</h3>
                  <p className="ref-type-muted mt-1">{t(locale, point.bodyKey)}</p>
                </div>
              </HighContrastCard>
            );
          })}
        </div>

        <HighContrastCard padding="lg" className="ref-landing-api-cta-card">
          <span className="ref-landing-coming-soon ref-landing-coming-soon-muted">
            {t(locale, 'landing.api.comingSoon')}
          </span>
          <h3 className="ref-type-h2 mt-3">{t(locale, 'landing.api.cardTitle')}</h3>
          <p className="ref-type-muted mt-2">{t(locale, 'landing.api.cardBody')}</p>
          <Link to="/login" className="ref-secondary-button ref-inline mt-4">
            {t(locale, 'landing.api.cta')}
          </Link>
        </HighContrastCard>
      </div>
    </section>
  );
}
