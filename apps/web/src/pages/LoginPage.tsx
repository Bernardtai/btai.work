import { Link, Navigate } from 'react-router-dom';
import { HighContrastCard } from '../components/cards/HighContrastCard';
import { PixelButton } from '../components/buttons/PixelButton';
import { GoogleMark } from '../components/landing/GoogleMark';
import { useAuth } from '../hooks/useAuth';
import { useLocale } from '../hooks/useLocale';
import { t } from '../i18n';
import { startGoogleAuth } from '../lib/googleAuth';
import { POST_LOGIN_PATH } from '../lib/routes';

export function LoginPage() {
  const locale = useLocale();
  const { session, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <div
          className="h-8 w-8 animate-pulse border-2 border-[var(--color-border)] bg-[var(--color-bg-elevated)]"
          role="status"
          aria-label="Loading"
        />
      </div>
    );
  }

  if (session) {
    return <Navigate to={POST_LOGIN_PATH} replace />;
  }

  return (
    <section className="mx-auto max-w-lg">
      <HighContrastCard variant="elevated" padding="lg">
        <p className="ref-screen-kicker">{t(locale, 'login.kicker')}</p>
        <h1 className="ref-type-h2 mt-2">{t(locale, 'login.title')}</h1>
        <p className="ref-type-muted mt-2">{t(locale, 'login.subtitle')}</p>
        <PixelButton
          type="button"
          className="mt-6 inline-flex items-center justify-center gap-2"
          onClick={() => startGoogleAuth()}
        >
          <GoogleMark className="ref-landing-hero-gmark" />
          {t(locale, 'login.google')}
        </PixelButton>
        <p className="ref-type-muted mt-4">{t(locale, 'login.trial')}</p>
        <Link to="/" className="ref-type-muted mt-4 inline-block text-[var(--color-accent)] hover:text-[var(--color-accent-hover)]">
          {t(locale, 'login.back')}
        </Link>
        {import.meta.env.DEV ? (
          <p className="ref-type-muted mt-4">
            Dev: set <code>localStorage.btai_auth_stub = &apos;true&apos;</code> then{' '}
            <Link to="/app" className="text-[var(--ref-purple-light)]">
              go to crews
            </Link>
          </p>
        ) : null}
      </HighContrastCard>
    </section>
  );
}
