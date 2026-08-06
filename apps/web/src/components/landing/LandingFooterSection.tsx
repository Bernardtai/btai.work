import { Link } from 'react-router-dom';
import { HighContrastCard } from '../cards/HighContrastCard';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import { LandingGoogleButton } from './LandingGoogleButton';

export function LandingFinalCtaSection() {
  const locale = useLocale();

  return (
    <section className="ref-landing-section ref-landing-final" aria-labelledby="landing-final-title">
      <HighContrastCard padding="lg" className="ref-landing-final-card">
        <h2 id="landing-final-title" className="ref-type-h2">
          {t(locale, 'landing.final.title')}
        </h2>
        <p className="ref-type-muted mt-2">{t(locale, 'landing.final.copy')}</p>
        <LandingGoogleButton>{t(locale, 'landing.final.cta')}</LandingGoogleButton>
      </HighContrastCard>
    </section>
  );
}

export function LandingFooterSection() {
  const locale = useLocale();

  return (
    <footer className="ref-landing-footer">
      <nav className="ref-landing-footer-nav" aria-label={t(locale, 'landing.footer.navLabel')}>
        <Link to="/login">{t(locale, 'landing.footer.login')}</Link>
        <Link to="/login">{t(locale, 'landing.footer.credits')}</Link>
      </nav>
      <p className="ref-landing-footer-copy">{t(locale, 'landing.footer.copyright')}</p>
    </footer>
  );
}
