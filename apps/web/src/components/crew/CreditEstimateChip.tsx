import { useLocale } from '../../hooks/useLocale';
import { formatCredits, t } from '../../i18n';
import { ShowcaseSkeleton } from '../showcase/ShowcaseSkeleton';
import { cn } from '../../lib/utils';

export type CreditEstimateChipProps = {
  credits: number;
  loading?: boolean;
  className?: string;
};

export function CreditEstimateChip({ credits, loading, className }: CreditEstimateChipProps) {
  const locale = useLocale();

  if (loading) {
    return <ShowcaseSkeleton className={cn('crew-credit-chip-skeleton', className)} />;
  }

  return (
    <span className={cn('ref-chip ref-chip-yellow crew-credit-chip', className)} aria-label={t(locale, 'run.quote')}>
      <span className="ref-chip-title">
        ~{formatCredits(locale, credits)} {t(locale, 'credits.unit')}
      </span>
    </span>
  );
}
