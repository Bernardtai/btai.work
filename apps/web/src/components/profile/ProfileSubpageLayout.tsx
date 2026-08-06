import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { SectionHeader } from '../patterns/SectionHeader';
import { ShowcaseBackButton } from '../showcase/ShowcaseBackButton';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import { APP_PROFILE_PATH } from '../../lib/routes';
import { cn } from '../../lib/utils';

export type ProfileSubpageLayoutProps = {
  title: string;
  breadcrumb: [string, string];
  trailing?: ReactNode;
  className?: string;
  children: ReactNode;
};

export function ProfileSubpageLayout({
  title,
  breadcrumb,
  trailing,
  className,
  children,
}: ProfileSubpageLayoutProps) {
  const locale = useLocale();
  const navigate = useNavigate();
  const [root, current] = breadcrumb;

  return (
    <section className={cn('app-profile-subpage', className)}>
      <ShowcaseBackButton
        label={t(locale, 'common.back')}
        className="app-profile-subpage-back"
        onClick={() => navigate(APP_PROFILE_PATH)}
      />

      <nav className="app-profile-breadcrumb" aria-label="Breadcrumb">
        <Link to={APP_PROFILE_PATH} className="app-profile-breadcrumb-root">
          {root}
        </Link>
        <span className="app-profile-breadcrumb-sep" aria-hidden>
          →
        </span>
        <span className="app-profile-breadcrumb-current">{current}</span>
      </nav>

      <div className="app-profile-subpage-header">
        {trailing ? (
          <SectionHeader title={title} trailing={trailing} />
        ) : (
          <h1 className="ref-type-h2 app-profile-subpage-title">{title}</h1>
        )}
      </div>

      <div className="app-profile-subpage-body">{children}</div>
    </section>
  );
}
