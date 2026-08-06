import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';

export function SocialLinksRow() {
  const locale = useLocale();

  return (
    <div className="flex flex-wrap items-center justify-center gap-3">
      <button type="button" className="ref-secondary-button">
        {t(locale, 'home.socialX')}
      </button>
      <button type="button" className="ref-secondary-button">
        {t(locale, 'home.socialFacebook')}
      </button>
      <button type="button" className="ref-secondary-button">
        {t(locale, 'home.socialLinkedIn')}
      </button>
    </div>
  );
}
