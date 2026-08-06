import type { ReactNode } from 'react';
import { HighContrastCard } from '../cards/HighContrastCard';
import { ShowcaseSkeleton } from '../showcase/ShowcaseSkeleton';
import { useLocale } from '../../hooks/useLocale';
import { formatCredits, t } from '../../i18n';

type CreditsSummaryCardProps = {
  available: number;
  reserved: number;
  spentInRange: number;
  topUpsInRange: number;
  rangeDays: 7 | 30;
  walletLoading?: boolean;
  topUpAction?: ReactNode;
};

export function CreditsSummaryCard({
  available,
  reserved,
  spentInRange,
  topUpsInRange,
  rangeDays,
  walletLoading = false,
  topUpAction,
}: CreditsSummaryCardProps) {
  const locale = useLocale();

  return (
    <HighContrastCard padding="lg" className="app-credits-summary">
      <div className="app-credits-summary-grid">
        <div>
          <p className="ref-type-muted">{t(locale, 'wallet.available')}</p>
          {walletLoading ? (
            <ShowcaseSkeleton className="mt-2 h-9 w-36" />
          ) : (
            <p className="ref-type-h2 mt-1 app-credits-summary-available">
              {formatCredits(locale, available)}
            </p>
          )}
          <p className="ref-type-muted mt-2 text-sm">
            {t(locale, 'wallet.reserved')}: {formatCredits(locale, reserved)}
          </p>
        </div>
        <div className="app-credits-summary-stats">
          <div>
            <p className="ref-type-muted">
              {t(locale, 'profile.credits.spentInRange').replace('{days}', String(rangeDays))}
            </p>
            <p className="ref-type-h3 mt-1 text-[var(--color-error)]">
              −{formatCredits(locale, spentInRange)}
            </p>
          </div>
          <div>
            <p className="ref-type-muted">
              {t(locale, 'profile.credits.topUpsInRange').replace('{days}', String(rangeDays))}
            </p>
            <p className="ref-type-h3 mt-1 text-[var(--color-success)]">
              +{formatCredits(locale, topUpsInRange)}
            </p>
          </div>
        </div>
        {topUpAction ? <div className="app-credits-summary-topup">{topUpAction}</div> : null}
      </div>
    </HighContrastCard>
  );
}
