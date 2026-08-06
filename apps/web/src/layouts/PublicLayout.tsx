import { Link, Outlet } from 'react-router-dom';
import { Logo } from '../components/Logo';
import { LocaleSwitcher } from '../components/shell/LocaleSwitcher';
import { ThemeModeToggle } from '../components/shell/ThemeModeToggle';
import { useLocale } from '../hooks/useLocale';
import { t } from '../i18n';

export function PublicLayout() {
  const locale = useLocale();

  return (
    <div className="relative min-h-screen">
      <header className="ref-panel !rounded-none !border-x-0 !border-t-0 !shadow-none">
        <div className="ref-landing-shell-header flex min-h-14 items-center justify-between gap-4">
          <Logo size="header" to="/" />
          <div className="flex items-center gap-2">
            <LocaleSwitcher />
            <ThemeModeToggle />
            <Link to="/login" className="ref-secondary-button !mt-0">
              {t(locale, 'nav.login')}
            </Link>
          </div>
        </div>
      </header>
      <main className="ref-landing-shell-main">
        <Outlet />
      </main>
    </div>
  );
}
